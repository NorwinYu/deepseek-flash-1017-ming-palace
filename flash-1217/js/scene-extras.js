/* 奉天殿 · 明代宫阙 — 庭院与远景：宫墙、廊庑、端门、华表、铜鼎、松树、远山 */
(function (global) {
  'use strict';
  const MP = global.MP;
  const { Builder, geo } = MP;
  const { quad, box, cylinder, sphere, tube, beam } = geo;
  const { hexToLinear: hex, lerp } = MP.util;
  const MPI = MP.sceneInfo;
  const H = MPI.helpers;
  const WHITE = [1, 1, 1];
  const C = MPI.C;
  const TAU = Math.PI * 2;

  /* ============================================================
     宫墙
     ============================================================ */
  function addWallRun(b, x1, z1, x2, z2) {
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(-dz, dx);
    const sub = new Builder();
    const h = 5.2, thick = 1.2;
    // 石基
    box(sub, 'marble', 0, 0.34, 0, len + 0.2, 0.68, thick + 0.34, [0.9, 0.89, 0.86]);
    box(sub, 'marble', 0, 0.73, 0, len + 0.08, 0.1, thick + 0.22, [1.0, 0.99, 0.95]);
    // 红墙
    box(sub, 'redWall', 0, (0.78 + h) / 2, 0, len, h - 0.78, thick, WHITE);
    // 檐下彩画垫板
    box(sub, 'painted', 0, h + 0.08, 0, len + 0.04, 0.26, thick + 0.2, C.tealDark);
    box(sub, 'gold', 0, h + 0.22, thick / 2 + 0.11, len + 0.06, 0.045, 0.035, WHITE);
    box(sub, 'gold', 0, h + 0.22, -thick / 2 - 0.11, len + 0.06, 0.045, 0.035, WHITE);
    // 墙顶黄琉璃瓦
    H.addRoof(sub, {
      eaveW: len + 1.7, eaveD: 3.1, eaveY: h + 0.34, topW: len - 0.35, topD: 0, topY: h + 1.36,
      cornerLift: 0.03, ridgeScale: 0.52, tileSpacing: 1.75, ribScale: 0.7, ribSeg: 2, nV: 4, maxU: 56,
      chiwen: false, beasts: 0, curl: 0.22, curlScale: 0.4, bells: false, withRidge: true,
      withRafters: false, withDiscs: false, thickness: 0.13,
    });
    const m = MP.mat4.multiply(MP.mat4.translation((x1 + x2) / 2, 0, (z1 + z2) / 2), MP.mat4.rotationY(yaw));
    b.merge(sub, m);
  }

  function addPerimeterWalls(b) {
    // 南墙（被端门断开）
    addWallRun(b, -57, 70, -14.6, 70);
    addWallRun(b, 14.6, 70, 57, 70);
    // 东西墙
    addWallRun(b, -57, -25, -57, 70);
    addWallRun(b, 57, -25, 57, 70);
    // 北墙
    addWallRun(b, -57, -25, 57, -25);
    // 四角墙垛
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      box(b, 'marble', sx * 57, 0.5, sz > 0 ? 70 : -25, 2.2, 1.0, 2.2, [0.86, 0.85, 0.82]);
    }
  }

  /* ============================================================
     廊庑（东西配殿）
     ============================================================ */
  function buildCorridor(sample) {
    const s = new Builder();
    const L = 42, half = L / 2, floorY = 0.42;
    const colZ = 3.9, wallZ = 1.9;
    // 台明
    box(s, 'marble', 0, 0.21, 0, L + 1.2, 0.42, 10.4, [0.92, 0.91, 0.88]);
    box(s, 'marble', 0, 0.43, 0, L + 0.8, 0.05, 10.0, [1.0, 0.99, 0.95]);
    // 墙（后檐、山墙、前檐墙）；向上延伸到屋面下沿，避免檐下看穿
    const backTop = 7.6, frontTop = 8.6, endTop = 7.6;
    box(s, 'redWall', 0, (floorY + backTop) / 2, -4.1, L, backTop - floorY, 0.42, WHITE);
    box(s, 'redWall', 0, (floorY + frontTop) / 2, wallZ, L, frontTop - floorY, 0.4, WHITE);
    for (const sx of [-1, 1]) {
      box(s, 'redWall', sx * half, (floorY + endTop) / 2, -1.1, 0.42, endTop - floorY, 6.4, WHITE);
    }
    // 檐柱
    for (let i = 0; i <= 12; i++) {
      const x = -half + i * (L / 12);
      box(s, 'marble', x, floorY + 0.1, colZ, 0.86, 0.2, 0.86, [0.96, 0.95, 0.92]);
      cylinder(s, 'marble', [x, floorY + 0.2, colZ], [x, floorY + 0.55, colZ], 0.4, 0.35, 18, [1.0, 0.99, 0.95]);
      cylinder(s, 'lacquer', [x, floorY + 0.45, colZ], [x, 5.7, colZ], 0.3, 0.27, 18, C.lacquer);
    }
    // 木装修：隔扇门与槛窗
    const out = wallZ + 0.23;
    const centers = [];
    for (let i = 0; i < 12; i++) {
      const cx = -half + 1.75 + i * 3.5;
      centers.push(cx);
      if (i % 3 === 1) {
        H.facePanel(s, 'front', 'doorHall', cx - 1.22, cx + 1.22, floorY + 0.18, 5.02, out);
        H.faceBox(s, 'front', out, cx, 5.14, 2.62, 0.14, 0.16, 'lacquer', C.red, 0.07);
      } else {
        H.facePanel(s, 'front', 'window', cx - 1.2, cx + 1.2, 2.65, 5.0, out);
        H.faceFrame(s, 'front', out, cx - 1.2, cx + 1.2, 2.65, 5.0, 0.1, 0.13, 'lacquer', C.red, 0.07);
        H.faceBand(s, 'front', out, cx - 1.32, cx + 1.32, 2.3, 0.34, 0.08, 'painted', C.tealDark, 0.05);
      }
    }
    H.faceBand(s, 'front', out, -half + 0.3, half - 0.3, 5.48, 0.42, 0.09, 'painted', C.greenDark, 0.05);
    H.faceBox(s, 'front', out, 0, 5.72, L - 0.6, 0.055, 0.12, 'gold', WHITE, 0.075);
    H.faceBox(s, 'front', out, 0, 5.25, L - 0.6, 0.055, 0.12, 'gold', WHITE, 0.075);
    // 额枋
    const beamY = 5.96;
    box(s, 'painted', 0, beamY, colZ, L + 1.0, 0.52, 0.5, C.blue);
    for (const yy of [beamY + 0.29, beamY - 0.29]) {
      box(s, 'gold', 0, yy, colZ + 0.26, L + 1.0, 0.045, 0.035, WHITE);
      box(s, 'gold', 0, yy, colZ - 0.26, L + 1.0, 0.045, 0.035, WHITE);
    }
    // 斗拱
    const pos = [];
    const nB = Math.round((L + 0.4) / 2.0);
    for (let i = 0; i <= nB; i++) pos.push({ x: -half - 0.2 + ((L + 0.4) * i) / nB, z: colZ, yaw: 0 });
    H.addBracketBand(s, sample, 6.24, pos);
    // 檐下垫板
    box(s, 'painted', 0, 6.92, 3.45, L + 0.8, 0.25, 0.45, C.tealDark);
    // 屋顶
    H.addRoof(s, {
      eaveW: 47.2, eaveD: 13.8, eaveY: 7.25, topW: 38, topD: 0, topY: 10.05, cornerLift: 0.38,
      ridgeScale: 0.8, tileSpacing: 0.78, ribScale: 0.85, ribSeg: 7, nV: 12, maxU: 46,
      chiwen: true, chiwenScale: 0.55, beasts: 2, curl: 0.7, curlScale: 0.9, bells: false,
      withRidge: true, withRafters: true, rafterSpacing: 0.72, withDiscs: true, discScale: 0.85,
      thickness: 0.18,
    });
    // 廊下灯笼
    for (const x of [-14, -3.5, 3.5, 14]) H.addLantern(s, x, 5.14, 3.4, 0.62);
    return s;
  }

  function addCorridors(b, sample) {
    const sub = buildCorridor(sample);
    b.merge(sub, MP.mat4.multiply(MP.mat4.translation(-48.8, 0, 32), MP.mat4.rotationY(Math.PI / 2)));
    b.merge(sub, MP.mat4.multiply(MP.mat4.translation(48.8, 0, 32), MP.mat4.rotationY(-Math.PI / 2)));
  }

  /* ============================================================
     端门（宫门）
     ============================================================ */
  function addGatePlaque(b, front) {
    const zc = front ? 5.12 : -5.12;
    const zq = front ? 5.185 : -5.185;
    const cy = 8.72;
    box(b, 'ink', 0, cy, zc, 3.5, 1.2, 0.12, WHITE);
    box(b, 'gold', 0, cy + 0.62, zc, 3.72, 0.11, 0.16, WHITE);
    box(b, 'gold', 0, cy - 0.62, zc, 3.72, 0.11, 0.16, WHITE);
    box(b, 'gold', -1.8, cy, zc, 0.11, 1.32, 0.16, WHITE);
    box(b, 'gold', 1.8, cy, zc, 0.11, 1.32, 0.16, WHITE);
    if (front) H.facePanel(b, 'front', 'plaqueGate', -1.6, 1.6, cy - 0.53, cy + 0.53, zq);
    else H.facePanel(b, 'back', 'plaqueGate', -1.6, 1.6, cy - 0.53, cy + 0.53, zq);
    for (const sx of [-1, 1]) {
      cylinder(b, 'gold', [sx * 1.25, cy + 0.64, zc], [sx * 1.25, 9.72, zc - (front ? 0.15 : -0.15)], 0.03, 0.03, 6, WHITE);
    }
  }

  function addGate(b, sample) {
    const s = new Builder();
    const floorY = 2.0;
    const platHW = 14.4, platHD = 6.9;

    // 台基
    box(s, 'marble', 0, 0.95, 0, 28, 1.9, 13, [0.93, 0.92, 0.89]);
    box(s, 'marble', 0, 0.12, 0, 28.25, 0.24, 13.25, [0.72, 0.71, 0.68]);
    box(s, 'marble', 0, 1.94, 0, 28.8, 0.12, 13.8, [1.05, 1.04, 1.0]);
    // 台基雕花带
    box(s, 'marbleCarved', 0, 1.26, platHD - 0.02, 26.6, 0.26, 0.03, [0.84, 0.82, 0.78]);
    box(s, 'marbleCarved', 0, 1.26, -platHD + 0.02, 26.6, 0.26, 0.03, [0.84, 0.82, 0.78]);

    // 台阶
    H.addStairFlight(s, 0, floorY, 6.9, 9.9, 11.0, 1, true);
    H.addStairFlight(s, 0, floorY, -6.9, -9.9, 9.0, -1, true);

    // 台基栏杆
    const posts = new Set();
    const hw = platHW - 0.08, hd = platHD - 0.08, sc = 0.62;
    H.addBalustradeSegment(s, -hw, hd, -6.2, hd, floorY, posts, sc);
    H.addBalustradeSegment(s, 6.2, hd, hw, hd, floorY, posts, sc);
    H.addBalustradeSegment(s, hw, hd, hw, -hd, floorY, posts, sc);
    H.addBalustradeSegment(s, hw, -hd, 5.2, -hd, floorY, posts, sc);
    H.addBalustradeSegment(s, -5.2, -hd, -hw, -hd, floorY, posts, sc);
    H.addBalustradeSegment(s, -hw, -hd, -hw, hd, floorY, posts, sc);

    // 殿身
    const bodyHW = 9.2, bodyHD = 3.4, wallTop = 8.6, gateWallTop = 11.0;
    box(s, 'redWall', 0, (floorY + gateWallTop) / 2, bodyHD, 18.85, gateWallTop - floorY, 0.45, WHITE);
    box(s, 'redWall', 0, (floorY + gateWallTop) / 2, -bodyHD, 18.85, gateWallTop - floorY, 0.45, WHITE);
    for (const sx of [-1, 1]) {
      box(s, 'redWall', sx * bodyHW, (floorY + gateWallTop) / 2, 0, 0.45, gateWallTop - floorY, 6.85, WHITE);
    }
    // 前、后檐柱
    const colsX = [-9.3, -6.0, -2.3, 2.3, 6.0, 9.3];
    for (const zz of [-4.2, 4.2]) {
      for (const x of colsX) {
        box(s, 'marble', x, floorY + 0.12, zz, 1.08, 0.24, 1.08, [0.98, 0.97, 0.94]);
        cylinder(s, 'marble', [x, floorY + 0.24, zz], [x, floorY + 0.6, zz], 0.48, 0.42, 20, [1.0, 0.99, 0.95]);
        cylinder(s, 'lacquer', [x, floorY + 0.5, zz], [x, wallTop, zz], 0.36, 0.33, 20, C.lacquer);
      }
    }

    // 门与窗
    const edges = [-9.2, -6.0, -2.3, 2.3, 6.0, 9.2];
    for (const face of ['front', 'back']) {
      const out = face === 'front' ? bodyHD + 0.26 : -(bodyHD + 0.26);
      const sgn = face === 'front' ? 1 : -1;
      // 三道板门
      for (let i = 1; i <= 3; i++) {
        H.facePanel(s, face, 'doorGate', edges[i] + 0.15, edges[i + 1] - 0.15, 2.34, 7.72, out);
      }
      for (const e of edges.slice(1, 5)) {
        H.faceBox(s, face, out, e, (2.28 + 7.8) / 2, 0.24, 5.52, 0.18, 'lacquer', C.red, 0.08);
      }
      H.faceBox(s, face, out, 0, 7.86, 12.2, 0.2, 0.2, 'lacquer', C.red, 0.08);
      H.faceBox(s, face, out, 0, 2.24, 12.2, 0.2, 0.3, 'marble', WHITE, 0.07);
      // 两侧槛窗
      for (const sx of [-1, 1]) {
        const cx = sx * 7.6;
        H.facePanel(s, face, 'window', cx - 1.15, cx + 1.15, 3.7, 6.85, out);
        H.faceFrame(s, face, out, cx - 1.15, cx + 1.15, 3.7, 6.85, 0.12, 0.15, 'lacquer', C.red, 0.08);
      }
      // 横披窗
      for (let i = 0; i < 5; i++) {
        H.facePanel(s, face, 'window', edges[i] + 0.22, edges[i + 1] - 0.22, 7.98, 8.43, out);
      }
      // 彩画板
      H.faceBand(s, face, out, -8.9, 8.9, 8.58, 0.22, 0.1, 'painted', C.blue, 0.05);
      H.faceBox(s, face, out, 0, 8.46, 18.6, 0.05, 0.13, 'gold', WHITE, 0.075);
      H.faceBox(s, face, out, 0, 8.7, 18.6, 0.05, 0.13, 'gold', WHITE, 0.075);
    }
    // 山面窗
    for (const face of ['left', 'right']) {
      const out = face === 'right' ? bodyHW + 0.255 : -(bodyHW + 0.255);
      for (const zc of [-1.75, 1.75]) {
        H.facePanel(s, face, 'window', zc - 1.25, zc + 1.25, 3.7, 6.85, out);
        H.faceFrame(s, face, out, zc - 1.25, zc + 1.25, 3.7, 6.85, 0.12, 0.15, 'lacquer', C.red, 0.08);
      }
      H.faceBand(s, face, out, -2.9, 2.9, 8.58, 0.22, 0.1, 'painted', C.blue, 0.05);
    }

    // 额枋
    const beamY = 8.76;
    box(s, 'painted', 0, beamY, 4.2, 20.4, 0.34, 0.48, C.blue);
    box(s, 'painted', 0, beamY, -4.2, 20.4, 0.34, 0.48, C.blue);
    box(s, 'painted', 9.3, beamY, 0, 0.48, 0.34, 8.2, C.blue);
    box(s, 'painted', -9.3, beamY, 0, 0.48, 0.34, 8.2, C.blue);
    for (const yy of [beamY + 0.19, beamY - 0.19]) {
      box(s, 'gold', 0, yy, 4.47, 20.45, 0.04, 0.03, WHITE);
      box(s, 'gold', 0, yy, -4.47, 20.45, 0.04, 0.03, WHITE);
      box(s, 'gold', 9.57, yy, 0, 0.03, 0.04, 8.25, WHITE);
      box(s, 'gold', -9.57, yy, 0, 0.03, 0.04, 8.25, WHITE);
    }
    // 斗拱
    const pos = H.bracketPositions(9.3, 4.2, 1.78, true);
    H.addBracketBand(s, sample, 8.95, pos);
    // 金线额枋垫板
    box(s, 'painted', 0, 8.84, 3.72, 18.5, 0.22, 0.3, C.tealDark);
    box(s, 'painted', 0, 8.84, -3.72, 18.5, 0.22, 0.3, C.tealDark);

    // 匾额
    addGatePlaque(s, true);
    addGatePlaque(s, false);

    // 屋顶
    H.addRoof(s, {
      eaveW: 27, eaveD: 14, eaveY: 9.95, topW: 15.8, topD: 0, topY: 14.15, cornerLift: 0.5,
      ridgeScale: 0.85, tileSpacing: 0.72, ribScale: 0.9, ribSeg: 8, nV: 14, maxU: 40,
      chiwen: true, chiwenScale: 0.85, beasts: 3, curl: 0.85, curlScale: 0.95, bells: true,
      withRidge: true, withRafters: true, rafterSpacing: 0.62, withDiscs: true, discScale: 0.85,
      thickness: 0.2,
    });

    const m = MP.mat4.translation(0, 0, 70);
    b.merge(s, m);
  }

  /* ============================================================
     华表
     ============================================================ */
  function addHuabiao(b, x, z) {
    // 须弥座
    cylinder(b, 'marble', [x, 0, z], [x, 0.42, z], 1.45, 1.32, 8, [0.95, 0.94, 0.91]);
    cylinder(b, 'marble', [x, 0.42, z], [x, 0.8, z], 1.08, 0.95, 8, [1.0, 0.99, 0.95]);
    cylinder(b, 'marbleCarved', [x, 0.8, z], [x, 0.98, z], 0.74, 0.56, 16, [0.9, 0.89, 0.86]);
    box(b, 'marble', x, 1.08, z, 1.5, 0.24, 1.5, [1.02, 1.01, 0.97]);
    box(b, 'marble', x, 1.24, z, 1.15, 0.1, 1.15, [0.94, 0.93, 0.9]);
    // 柱身
    cylinder(b, 'marble', [x, 1.26, z], [x, 8.2, z], 0.38, 0.3, 22, [1.0, 0.99, 0.96]);
    // 盘龙（以石色浮雕带表现）
    const helix = [];
    const turns = 3.1, N = 54;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const y = lerp(1.8, 6.85, t);
      const r = lerp(0.41, 0.36, t);
      const a = t * TAU * turns;
      helix.push([x + Math.cos(a) * r, y, z + Math.sin(a) * r]);
    }
    tube(b, 'marbleCarved', helix, 0.075, 6, [0.86, 0.85, 0.82], true);
    // 云板
    sphere(b, 'marbleCarved', x, 7.45, z, 2.1, 0.46, 0.2, 22, [1.0, 0.99, 0.95]);
    for (const sx of [-1, 1]) {
      sphere(b, 'marbleCarved', x + sx * 1.62, 7.78, z, 0.62, 0.5, 0.19, 16, [1.02, 1.01, 0.97]);
      sphere(b, 'marbleCarved', x + sx * 1.62, 7.78, z, 0.3, 0.24, 0.24, 12, [1.05, 1.04, 1.0]);
    }
    // 承露盘与望天吼
    cylinder(b, 'marble', [x, 8.2, z], [x, 8.34, z], 0.5, 0.66, 16, [1.0, 0.99, 0.95]);
    cylinder(b, 'marble', [x, 8.34, z], [x, 8.5, z], 0.68, 0.58, 16, [0.95, 0.94, 0.9]);
    sphere(b, 'marble', x, 8.72, z, 0.36, 0.3, 0.34, 14, [1.02, 1.01, 0.97]);
    sphere(b, 'marble', x + 0.12, 9.03, z, 0.24, 0.24, 0.22, 14, [1.04, 1.03, 0.99]);
    cylinder(b, 'marble', [x + 0.12, 9.18, z - 0.12], [x + 0.1, 9.42, z - 0.14], 0.07, 0.025, 8, [1.0, 0.99, 0.95]);
    cylinder(b, 'marble', [x + 0.12, 9.18, z + 0.12], [x + 0.1, 9.42, z + 0.14], 0.07, 0.025, 8, [1.0, 0.99, 0.95]);
    // 底座抱鼓石
    for (const sx of [-1, 1]) {
      sphere(b, 'marbleCarved', x + sx * 0.92, 1.5, z, 0.48, 0.58, 0.34, 16, [1.0, 0.99, 0.95]);
    }
  }

  /* ============================================================
     铜鼎香炉
     ============================================================ */
  function addBurner(b, x, z) {
    // 石座
    cylinder(b, 'marble', [x, 0, z], [x, 0.28, z], 1.95, 1.85, 26, [0.94, 0.93, 0.9]);
    cylinder(b, 'marble', [x, 0.28, z], [x, 0.52, z], 1.6, 1.45, 26, [1.0, 0.99, 0.95]);
    // 三足
    const angles = [Math.PI / 2, Math.PI / 2 + TAU / 3, Math.PI / 2 - TAU / 3];
    for (const a of angles) {
      const lx = x + Math.cos(a) * 0.95, lz = z + Math.sin(a) * 0.95;
      cylinder(b, 'bronze', [lx, 0.5, lz], [lx, 2.02, lz], 0.3, 0.22, 18, [0.9, 0.88, 0.84]);
      sphere(b, 'bronze', lx, 0.58, lz, 0.36, 0.2, 0.36, 16, [0.9, 0.88, 0.84]);
    }
    // 鼎身
    sphere(b, 'bronze', x, 2.35, z, 1.2, 0.95, 1.2, 28, WHITE);
    cylinder(b, 'bronze', [x, 2.92, z], [x, 3.12, z], 1.12, 1.25, 28, WHITE);
    cylinder(b, 'gold', [x, 3.12, z], [x, 3.2, z], 1.26, 1.26, 28, [0.95, 0.86, 0.62]);
    cylinder(b, 'bronze', [x, 3.2, z], [x, 3.26, z], 1.25, 1.15, 28, WHITE);
    // 炉膛：炭灰与余烬（不用整块发光圆盘，避免“平底锅”感）
    cylinder(b, 'ink', [x, 3.263, z], [x, 3.272, z], 1.04, 1.04, 26, WHITE);
    const rnd = MP.rng(Math.round(x * 13 + z * 7));
    // 中心微隆的炭堆
    sphere(b, 'ink', x, 3.2, z, 0.62, 0.18, 0.62, 16, WHITE);
    for (let i = 0; i < 24; i++) {
      const a = rnd() * TAU, r = Math.sqrt(rnd()) * 0.82;
      const isCoal = i % 2 === 0;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      const py = 3.29 + (1 - r) * 0.1 + rnd() * 0.035;
      const rr = 0.055 + rnd() * 0.09;
      sphere(b, isCoal ? 'ember' : 'bronze', px, py, pz, rr, rr * 0.7, rr, 8, isCoal ? WHITE : [0.55, 0.5, 0.44]);
    }
    // 双耳
    for (const sx of [-1, 1]) {
      tube(b, 'bronze', [
        [x + sx * 0.95, 3.12, z], [x + sx * 1.22, 3.5, z], [x + sx * 1.3, 3.9, z],
        [x + sx * 1.16, 4.14, z], [x + sx * 0.92, 4.18, z], [x + sx * 0.8, 4.0, z],
      ], [0.1, 0.11, 0.1, 0.09, 0.08, 0.075], 8, WHITE, true);
    }
    // 腹部弦纹与乳钉
    cylinder(b, 'bronze', [x, 2.45, z], [x, 2.55, z], 1.165, 1.17, 26, [1.08, 1.02, 0.92]);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      sphere(b, 'gold', x + Math.cos(a) * 1.175, 2.8, z + Math.sin(a) * 1.175, 0.085, 0.085, 0.085, 8, WHITE);
    }
  }

  /* ============================================================
     松树
     ============================================================ */
  const PINE_COLORS = [hex('#405b43'), hex('#36503c'), hex('#496449'), hex('#2f4838'), hex('#526c4e')];

  function addPine(b, x, z, h, seed) {
    const rnd = MP.rng(seed * 7919 + 113);
    const sc = h / 12;
    const leanX = (rnd() - 0.5) * 2.4;
    const leanZ = (rnd() - 0.5) * 1.6;
    function trunkAt(t) {
      return [
        x + leanX * Math.pow(t, 1.3) + Math.sin(t * 3.8 + seed) * 0.25 * sc,
        Math.max(0, t) * h * 0.9,
        z + leanZ * Math.pow(t, 1.3) + Math.cos(t * 3.3 + seed) * 0.22 * sc,
      ];
    }
    // 主干
    const tList = [0, 0.2, 0.4, 0.58, 0.74, 0.88, 1.0];
    tube(b, 'trunk', tList.map(trunkAt), [0.045 * h, 0.038 * h, 0.031 * h, 0.025 * h, 0.018 * h, 0.012 * h, 0.006 * h], 9, [0.82, 0.8, 0.76], true);
    // 侧根
    for (let r = 0; r < 3; r++) {
      const a = seed * 1.7 + r * TAU / 3 + rnd() * 0.4;
      tube(b, 'trunk', [[x, 0.38, z], [x + Math.cos(a) * 0.75 * sc, 0.22, z + Math.sin(a) * 0.75 * sc], [x + Math.cos(a) * 1.6 * sc, 0.05, z + Math.sin(a) * 1.6 * sc]],
        [0.032 * h, 0.022 * h, 0.008 * h], 6, [0.78, 0.76, 0.72], false);
    }
    // 密实的柏/松冠层：主轴上的多个交叠椭球团
    const pads = 9;
    for (let k = 0; k < pads; k++) {
      const t = 0.3 + (0.7 * k) / (pads - 1);
      const base = trunkAt(t);
      const top = k === pads - 1;
      const lateral = top ? 0.15 * sc : (rnd() - 0.5) * (1.15 - 0.45 * t) * sc * 1.6;
      const ang = rnd() * TAU;
      const px = base[0] + lateral;
      const pz = base[2] + Math.sin(ang) * 0.5 * sc * (1 - t * 0.5);
      const py = base[1] + (rnd() - 0.5) * 0.36 * sc + 0.35 * sc;
      const rx = (1.05 + rnd() * 0.45) * sc * (1.06 - 0.15 * t);
      const rz = (1.0 + rnd() * 0.4) * sc * (1.06 - 0.15 * t);
      const ry = (0.95 + rnd() * 0.5) * sc;
      // 少量外伸枝
      if (!top && rnd() < 0.6) {
        const a = ang;
        tube(b, 'trunk', [[base[0], base[1] - 0.15, base[2]], [base[0] + Math.cos(a) * 0.55 * sc, base[1] + 0.25, base[2] + Math.sin(a) * 0.55 * sc]],
          [0.011 * h, 0.004 * h], 5, [0.78, 0.76, 0.72], false);
      }
      sphere(b, 'foliage', px, py, pz, rx, ry, rz, 12, PINE_COLORS[Math.floor(rnd() * PINE_COLORS.length)]);
      // 两簇小团，打破规则轮廓；下深上浅
      for (let s = 0; s < 2; s++) {
        const a2 = rnd() * TAU;
        sphere(b, 'foliage',
          px + Math.cos(a2) * rx * (0.45 + rnd() * 0.35),
          py + (rnd() - 0.35) * 0.75 * ry,
          pz + Math.sin(a2) * rz * (0.45 + rnd() * 0.35),
          rx * (0.5 + rnd() * 0.18), ry * (0.55 + rnd() * 0.2), rz * (0.5 + rnd() * 0.18), 10,
          PINE_COLORS[Math.floor(rnd() * (s === 0 ? 3 : PINE_COLORS.length))]);
      }
    }
    // 顶端
    const tip = trunkAt(1.03);
    sphere(b, 'foliage', tip[0], tip[1] + 0.55 * sc, tip[2], 0.75 * sc, 0.95 * sc, 0.7 * sc, 10, PINE_COLORS[3]);
  }

  function addTrees(b) {
    // 树全部布置在环视轨道之外的背景中，避免旋转视角时镜头突然撞进树冠
    const list = [
      [-86, -42, 17, 1], [-11, -94, 16, 2], [-40, -88, 15, 3], [20, -94, 15, 4],
      [52, -82, 14, 5], [84, -60, 16, 6], [-96, 8, 16, 7], [-97, 44, 15, 8],
      [96, 8, 16, 9], [96, 46, 15, 10], [92, 80, 15, 11], [-56, 100, 15, 12],
      [-18, 104, 16, 13], [22, 108, 15, 14], [58, 100, 16, 15], [-96, 84, 15, 16],
      [92, -12, 15, 17], [40, -100, 14, 18],
    ];
    for (const [x, z, h, seed] of list) addPine(b, x, z, h, seed);
  }

  /* ============================================================
     远山：三层环抱的剪影
     ============================================================ */
  function addMountainRing(b, radius, baseH, amp, seed, period, colA, colB, segments, sharp) {
    const pos = [], nor = [], col = [], uv = [], idx = [];
    const R = segments;
    const topPoints = [];
    for (let i = 0; i < R; i++) {
      const u = i / R;
      const n1 = MP.noise.fbm(u, 0.5, period, 5, seed);
      const n2 = MP.noise.fbm(u, 0.5, period * 5, 4, seed + 977);
      const n3 = MP.noise.fbm(u, 0.5, period * 13, 2, seed + 1931);
      const ridge = Math.pow(Math.max(0, (n1 - 0.3) / 0.7), 1.55);
      const jag = Math.pow(Math.abs(n2 - 0.5) * 2, 0.8) * (sharp === undefined ? 0.18 : sharp);
      const topY = baseH + amp * (ridge * 0.92 + jag * 0.28 + (n3 - 0.5) * 0.1);
      const a = u * TAU;
      topPoints.push({ x: Math.cos(a) * radius, y: topY, z: Math.sin(a) * radius, nx: -Math.cos(a), nz: -Math.sin(a), h: topY });
    }
    const hBase = -2;
    for (let i = 0; i <= R; i++) {
      const p = topPoints[i % R];
      // 底部
      pos.push(p.x, hBase, p.z);
      nor.push(p.nx * 0.75, 0.65, p.nz * 0.75);
      uv.push((i / R) * 10, 0);
      col.push(colA[0] * 0.86, colA[1] * 0.86, colA[2] * 0.86);
      // 顶部
      pos.push(p.x, p.y, p.z);
      nor.push(p.nx * 0.55, 0.84, p.nz * 0.55);
      uv.push((i / R) * 10, 1);
      const tt = Math.min(1, Math.max(0, (p.y - baseH) / (amp + 1)));
      col.push(lerp(colA[0], colB[0], tt), lerp(colA[1], colB[1], tt), lerp(colA[2], colB[2], tt));
    }
    for (let i = 0; i < R; i++) {
      const a = i * 2, b0 = (i + 1) * 2, c = b0 + 1, d = a + 1;
      idx.push(a, b0, c, a, c, d);
    }
    b.add('mountain', pos, nor, uv, col, idx);
  }

  function addMountains(b) {
    // 三层远山：越远越淡、越蓝，山脊压低，为天空与云留出空间
    addMountainRing(b, 440, 3, 58, 1101, 5, hex('#42506b'), hex('#7e90ab'), 240, 0.22);
    addMountainRing(b, 330, 1, 36, 2203, 7, hex('#344957'), hex('#697d8c'), 210, 0.2);
    addMountainRing(b, 240, -1, 22, 3307, 9, hex('#2e3f38'), hex('#556652'), 190, 0.16);
  }

  /* ============================================================
     汇总
     ============================================================ */
  MP.sceneExtras = function (b) {
    const sample = H.addBracketSample();
    addPerimeterWalls(b);
    addCorridors(b, sample);
    addGate(b, sample);
    addHuabiao(b, -21.5, 35.5);
    addHuabiao(b, 21.5, 35.5);
    addBurner(b, -10.2, 27.4);
    addBurner(b, 10.2, 27.4);
    addTrees(b);
    addMountains(b);
  };
})(window);
