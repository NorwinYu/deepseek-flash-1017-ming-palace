/* 奉天殿 · 明代宫阙 — 程序化材质：所有纹理均在浏览器里即时生成，无外部图片 */
(function (global) {
  'use strict';
  const MP = global.MP;
  const { clamp, lerp, smoothstep, hexToLinear } = MP.util;
  const { fbm, pnoise, hash2 } = MP.noise;
  const TAU = Math.PI * 2;

  /* ============================================================
     基础：高度场 → 法线贴图
     ============================================================ */
  function normalFromHeight(h, w, ht, strength) {
    const out = new Uint8Array(w * ht * 4);
    for (let y = 0; y < ht; y++) {
      const yu = (y - 1 + ht) % ht, yd = (y + 1) % ht;
      for (let x = 0; x < w; x++) {
        const xl = (x - 1 + w) % w, xr = (x + 1) % w;
        const hl = h[y * w + xl], hr = h[y * w + xr];
        const hu = h[yu * w + x], hd = h[yd * w + x];
        let nx = (hl - hr) * strength;
        let ny = (hu - hd) * strength;
        let nz = 1;
        const len = Math.hypot(nx, ny, nz) || 1;
        const i = (y * w + x) * 4;
        out[i] = clamp((nx / len) * 0.5 + 0.5, 0, 1) * 255;
        out[i + 1] = clamp((ny / len) * 0.5 + 0.5, 0, 1) * 255;
        out[i + 2] = clamp((nz / len) * 0.5 + 0.5, 0, 1) * 255;
        out[i + 3] = 255;
      }
    }
    return out;
  }

  function blurHeight(h, w, ht, passes) {
    let src = h;
    for (let p = 0; p < passes; p++) {
      const tmp = new Float32Array(src.length);
      const dst = new Float32Array(src.length);
      for (let y = 0; y < ht; y++) {
        for (let x = 0; x < w; x++) {
          const xl = (x - 1 + w) % w, xr = (x + 1) % w;
          tmp[y * w + x] = (src[y * w + xl] + src[y * w + x] * 2 + src[y * w + xr]) * 0.25;
        }
      }
      for (let y = 0; y < ht; y++) {
        const yu = (y - 1 + ht) % ht, yd = (y + 1) % ht;
        for (let x = 0; x < w; x++) {
          dst[y * w + x] = (tmp[yu * w + x] + tmp[y * w + x] * 2 + tmp[yd * w + x]) * 0.25;
        }
      }
      src = dst;
    }
    return src;
  }

  /* 逐像素生成贴图：fn(u,v) → [r,g,b(0..255), height(0..1)] */
  function generate(w, ht, fn, normalStrength) {
    const albedo = new Uint8Array(w * ht * 4);
    const h = new Float32Array(w * ht);
    for (let y = 0; y < ht; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w, v = (y + 0.5) / ht;
        const o = fn(u, v, x, y);
        const i = y * w + x;
        h[i] = clamp(o[3], 0, 1);
        const j = i * 4;
        albedo[j] = clamp(o[0], 0, 255);
        albedo[j + 1] = clamp(o[1], 0, 255);
        albedo[j + 2] = clamp(o[2], 0, 255);
        albedo[j + 3] = 255;
      }
    }
    return { w, h: ht, albedo, normal: normalFromHeight(h, w, ht, normalStrength || 3) };
  }

  /* ============================================================
     程序化平铺纹理
     ============================================================ */
  function texMarble() {
    return generate(512, 512, (u, v) => {
      const n1 = fbm(u, v, 4, 5, 11), n2 = fbm(u, v, 16, 3, 33), n3 = fbm(u, v, 48, 2, 47);
      const warp = fbm(u, v, 3, 3, 71);
      const vein = Math.pow(Math.abs(Math.sin(TAU * (u * 2 + v + warp * 0.35))), 16);
      const lum = 0.82 + 0.24 * (n1 - 0.5) + 0.12 * (n2 - 0.5) + 0.04 * (n3 - 0.5) - 0.13 * vein;
      const c = clamp(lum, 0.55, 1.15);
      return [208 * c + 5, 201 * c + 4, 187 * c + 2, clamp(0.45 + 0.25 * (n1 - 0.5) + 0.18 * (n2 - 0.5) + 0.1 * (n3 - 0.5) - 0.08 * vein, 0, 1)];
    }, 4.5);
  }

  function texMarbleCarved() {
    return generate(512, 512, (u, v) => {
      const w1 = Math.sin(TAU * (v + 0.22 * Math.sin(TAU * u * 2)));
      const w2 = Math.sin(TAU * (u * 2 + 0.18 * Math.sin(TAU * v * 2)));
      const w3 = Math.sin(TAU * (u * 4 + v * 2 + 0.2 * w1));
      let h = 0.5 + 0.17 * w1 * Math.cos(TAU * u * 2) + 0.14 * w2 * Math.cos(TAU * v * 2) + 0.07 * w3;
      h += 0.16 * (fbm(u, v, 4, 3, 83) - 0.5);
      h = clamp(h, 0, 1);
      const shade = 0.7 + 0.44 * h + 0.08 * (fbm(u, v, 18, 2, 91) - 0.5);
      return [212 * shade, 205 * shade, 191 * shade, h];
    }, 7.0);
  }

  function texFloor() {
    return generate(512, 512, (u, v) => {
      const tiles = 4;
      const gx = u * tiles, gy = v * tiles;
      const ix = Math.floor(gx), iy = Math.floor(gy);
      const fx = gx - ix, fy = gy - iy;
      const tileTone = 0.82 + 0.32 * hash2(ix, iy, 7);
      const n = fbm(u, v, 8, 4, 21), n2 = fbm(u, v, 48, 2, 33);
      const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
      const joint = smoothstep(0.004, 0.026, edge);
      let lum = tileTone * (0.86 + 0.30 * (n - 0.5) * 2 + 0.09 * (n2 - 0.5) * 2);
      let r = lerp(91, 152 * lum, joint);
      let g = lerp(86, 146 * lum, joint);
      let b = lerp(78, 134 * lum, joint);
      return [r, g, b, 0.25 + 0.55 * joint + 0.15 * (n - 0.5) + 0.05 * (n2 - 0.5)];
    }, 3.4);
  }

  function texEarth() {
    return generate(512, 512, (u, v) => {
      const n = fbm(u, v, 3, 5, 101), n2 = fbm(u, v, 12, 3, 131), n3 = fbm(u, v, 40, 2, 151);
      const green = smoothstep(0.48, 0.68, n2);
      const lum = 0.82 + 0.36 * (n - 0.5) + 0.14 * (n3 - 0.5);
      const a = [126, 116, 92], b = [87, 99, 65];
      const c = MP.util.mixColor(a, b, green);
      return [c[0] * lum, c[1] * lum, c[2] * lum, 0.5 + 0.25 * (n - 0.5) + 0.12 * (n2 - 0.5)];
    }, 2.4);
  }

  function texRoof() {
    return generate(512, 512, (u, v) => {
      const rows = 8;
      const f = v * rows;
      const ff = f - Math.floor(f);
      const lip = Math.exp(-Math.pow((ff - 0.13) / 0.085, 2));
      const seam = smoothstep(0.86, 1.0, ff);
      const glaze = fbm(u, v, 8, 4, 201), fine = fbm(u, v, 40, 2, 211);
      const lum = 0.9 + 0.2 * (glaze - 0.5) + 0.07 * (fine - 0.5) + 0.1 * lip - 0.1 * seam;
      return [205 * lum, 154 * lum, 63 * lum, 0.35 + 0.22 * Math.sin(Math.PI * ff) + 0.08 * (fbm(u, v, 32, 2, 221) - 0.5) - 0.18 * seam];
    }, 1.9);
  }

  function texRedWall() {
    return generate(512, 512, (u, v) => {
      const n1 = fbm(u, v, 4, 5, 301), n2 = fbm(u, v, 20, 3, 311);
      const streak = smoothstep(0.56, 0.86, pnoise(u * 36, v * 3, 36, 3, 321));
      const blot = smoothstep(0.58, 0.82, n1);
      const lum = 0.9 + 0.2 * (n1 - 0.5) + 0.1 * (n2 - 0.5) - 0.16 * streak - 0.08 * blot;
      return [148 * lum + 5, 47 * lum + 4, 36 * lum + 3, 0.45 + 0.3 * (n1 - 0.5) + 0.15 * (n2 - 0.5) - 0.12 * streak];
    }, 5.0);
  }

  function texPainted() {
    return generate(512, 512, (u, v) => {
      const grain = pnoise(u * 5, v * 56, 5, 56, 401);
      const grain2 = pnoise(u * 11, v * 90, 11, 90, 421);
      const n = fbm(u, v, 10, 3, 411);
      const lum = 0.70 + 0.28 * grain + 0.10 * grain2 + 0.14 * (n - 0.5);
      const c = clamp(lum, 0.45, 1.08);
      return [222 * c, 214 * c, 199 * c, 0.45 + 0.3 * (grain - 0.5) + 0.2 * (grain2 - 0.5) + 0.1 * (n - 0.5)];
    }, 4.5);
  }

  function texLacquer() {
    // 竖直木纹 / 漆面流痕：u 方向变化快、v 方向变化慢，适合柱身
    return generate(256, 256, (u, v) => {
      const n1 = pnoise(u * 14, v * 2, 14, 2, 731);
      const n2 = pnoise(u * 46, v * 5, 46, 5, 743);
      const blot = fbm(u, v, 5, 3, 757);
      const lum = 0.9 + 0.14 * (n1 - 0.5) + 0.07 * (n2 - 0.5) + 0.09 * (blot - 0.5);
      const c = clamp(lum, 0.62, 1.06);
      return [233 * c, 230 * c, 224 * c, 0.5 + 0.24 * (n1 - 0.5) + 0.14 * (n2 - 0.5) + 0.08 * (blot - 0.5)];
    }, 3.0);
  }

  function texGold() {
    return generate(256, 256, (u, v) => {
      const n1 = fbm(u, v, 5, 5, 451), n2 = fbm(u, v, 28, 3, 461);
      const scratch = Math.pow(Math.abs(Math.sin(TAU * (u * 4 + v * 3 + n1 * 0.4))), 22);
      const lum = 0.82 + 0.26 * (n1 - 0.5) + 0.12 * (n2 - 0.5) + 0.12 * scratch;
      const c = clamp(lum, 0.6, 1.1);
      return [238 * c, 231 * c, 216 * c, 0.5 + 0.22 * (n1 - 0.5) + 0.12 * (n2 - 0.5) + 0.15 * scratch];
    }, 2.5);
  }

  function texBronze() {
    return generate(512, 512, (u, v) => {
      const patina = fbm(u, v, 4, 5, 501), detail = fbm(u, v, 24, 3, 511);
      const green = smoothstep(0.38, 0.68, patina);
      const base = MP.util.mixColor([113, 78, 45], [80, 108, 89], green);
      const dark = smoothstep(0.6, 0.85, 1 - patina) * 0.25;
      const lum = 0.76 + 0.34 * (detail - 0.5) * 2 - dark;
      return [base[0] * lum, base[1] * lum, base[2] * lum, 0.5 + 0.25 * (patina - 0.5) + 0.18 * (detail - 0.5)];
    }, 4.0);
  }

  function texFoliage() {
    return generate(256, 256, (u, v) => {
      const n = fbm(u, v, 7, 4, 601), d = fbm(u, v, 28, 2, 611);
      const clump = smoothstep(0.42, 0.62, n);
      const lum = 0.65 + 0.34 * d + 0.12 * clump;
      return [205 * lum, 220 * lum, 200 * lum, 0.32 + 0.5 * clump + 0.16 * (d - 0.5)];
    }, 6.0);
  }

  function texLantern() {
    return generate(256, 256, (u, v) => {
      const rib = Math.pow(Math.abs(Math.sin(u * TAU * 8)), 0.35);
      const body = 0.55 + 0.36 * Math.sin(Math.PI * v);
      const lum = body * (0.82 + 0.18 * rib);
      return [226 * lum, 64 * lum, 28 * lum, 0.5 + 0.22 * rib];
    }, 2.0);
  }

  /* ============================================================
     Canvas 2D 纹理
     ============================================================ */
  function makeCanvas(w, ht) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = ht;
    return c;
  }
  function gray(x) {
    const v = Math.round(clamp(x, 0, 1) * 255);
    return 'rgb(' + v + ',' + v + ',' + v + ')';
  }
  function spiral(ctx, cx, cy, r0, r1, turns, rot, dir) {
    ctx.beginPath();
    const N = 48;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const a = rot + dir * t * TAU * turns;
      const r = lerp(r0, r1, t);
      const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.82;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  function fromCanvasPair(w, ht, drawColor, drawHeight, strength, blurPasses) {
    const cc = makeCanvas(w, ht), ch = makeCanvas(w, ht);
    const cctx = cc.getContext('2d'), hctx = ch.getContext('2d');
    drawColor(cctx, w, ht);
    drawHeight(hctx, w, ht);
    const cdata = cctx.getImageData(0, 0, w, ht).data;
    const hdata = hctx.getImageData(0, 0, w, ht).data;
    const h = new Float32Array(w * ht);
    for (let i = 0; i < w * ht; i++) h[i] = hdata[i * 4] / 255;
    const hb = blurPasses ? blurHeight(h, w, ht, blurPasses) : h;
    return { w, h: ht, albedo: new Uint8Array(cdata), normal: normalFromHeight(hb, w, ht, strength) };
  }

  /* 石雕背景：高度图 → 大理石浮雕贴图 */
  function reliefToMarble(height, w, ht, strength, seed) {
    const albedo = new Uint8Array(w * ht * 4);
    for (let y = 0; y < ht; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const hh = height[i];
        const u = (x + 0.5) / w, v = (y + 0.5) / ht;
        const n = fbm(u, v, 5, 4, seed || 733);
        const shade = clamp(0.79 + 0.23 * hh + 0.08 * (n - 0.5), 0.5, 1.06);
        const j = i * 4;
        albedo[j] = 214 * shade + 4;
        albedo[j + 1] = 207 * shade + 3;
        albedo[j + 2] = 193 * shade + 2;
        albedo[j + 3] = 255;
      }
    }
    return { w, h: ht, albedo, normal: normalFromHeight(height, w, ht, strength) };
  }

  /* ---------- 菱花隔扇门（大殿） ---------- */
  const DOOR_LAYOUT = { mx: 20, gap: 12, leafW: 230, top: 20, bottom: 20, iy: 58, ih: 470, railY: 538, railH: 48, panelY: 600, panelH: 386 };

  function drawHallDoorColor(ctx, w, ht) {
    ctx.fillStyle = '#2b0907';
    ctx.fillRect(0, 0, w, ht);
    const L = DOOR_LAYOUT;
    const leaves = [{ x: L.mx }, { x: L.mx + L.leafW + L.gap }];
    const rng = MP.rng(9001);
    for (let li = 0; li < leaves.length; li++) {
      const x = leaves[li].x, lw = L.leafW;
      const g = ctx.createLinearGradient(0, 30, 0, 1000);
      g.addColorStop(0, '#8f2118'); g.addColorStop(0.5, '#7b1a12'); g.addColorStop(1, '#5d110d');
      ctx.fillStyle = g;
      ctx.fillRect(x, 20, lw, 984);
      // 外框
      ctx.strokeStyle = '#3a0c08'; ctx.lineWidth = 16;
      ctx.strokeRect(x + 10, 30, lw - 20, 964);
      ctx.strokeStyle = '#b98d42'; ctx.lineWidth = 3;
      ctx.strokeRect(x + 22, 42, lw - 44, 940);
      // 上部格心
      const ix = x + 34, iw = lw - 68;
      const pg = ctx.createLinearGradient(0, L.iy, 0, L.iy + L.ih);
      pg.addColorStop(0, '#c69a5d'); pg.addColorStop(0.55, '#b98a4e'); pg.addColorStop(1, '#a67842');
      ctx.fillStyle = pg;
      ctx.fillRect(ix, L.iy, iw, L.ih);
      ctx.save();
      ctx.beginPath(); ctx.rect(ix, L.iy, iw, L.ih); ctx.clip();
      for (let k = 0; k < 26; k++) {
        ctx.fillStyle = 'rgba(86,44,22,' + (0.03 + rng() * 0.06) + ')';
        ctx.beginPath();
        ctx.arc(ix + rng() * iw, L.iy + rng() * L.ih, 8 + rng() * 34, 0, TAU);
        ctx.fill();
      }
      ctx.strokeStyle = '#4b130d'; ctx.lineWidth = 5; ctx.lineCap = 'butt';
      for (let k = -L.ih; k < iw + L.ih; k += 36) {
        ctx.beginPath(); ctx.moveTo(ix + k, L.iy); ctx.lineTo(ix + k + L.ih, L.iy + L.ih); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ix + k, L.iy + L.ih); ctx.lineTo(ix + k + L.ih, L.iy); ctx.stroke();
      }
      ctx.strokeStyle = '#6b2c1b'; ctx.lineWidth = 1.5;
      for (let k = -L.ih; k < iw + L.ih; k += 36) {
        ctx.beginPath(); ctx.moveTo(ix + k + 2, L.iy); ctx.lineTo(ix + k + L.ih + 2, L.iy + L.ih); ctx.stroke();
      }
      for (let k = 0; k <= 4; k++) {
        const yy = L.iy + (k / 4) * L.ih;
        ctx.fillStyle = '#5a170f'; ctx.fillRect(ix, yy - 4, iw, 8);
        ctx.fillStyle = 'rgba(202,154,76,.55)'; ctx.fillRect(ix, yy - 1, iw, 2);
      }
      for (let k = 0; k <= 2; k++) {
        const xx = ix + (k / 2) * iw;
        ctx.fillStyle = '#5a170f'; ctx.fillRect(xx - 4, L.iy, 8, L.ih);
        ctx.fillStyle = 'rgba(202,154,76,.55)'; ctx.fillRect(xx - 1, L.iy, 2, L.ih);
      }
      ctx.restore();
      ctx.strokeStyle = '#40100b'; ctx.lineWidth = 12; ctx.strokeRect(ix, L.iy, iw, L.ih);
      ctx.strokeStyle = '#d7ae62'; ctx.lineWidth = 2.5; ctx.strokeRect(ix + 8, L.iy + 8, iw - 16, L.ih - 16);
      // 中槛
      const rg = ctx.createLinearGradient(0, L.railY, 0, L.railY + L.railH);
      rg.addColorStop(0, '#a42a1c'); rg.addColorStop(1, '#7a180f');
      ctx.fillStyle = rg; ctx.fillRect(x + 30, L.railY, lw - 60, L.railH);
      ctx.fillStyle = '#3e0d09'; ctx.fillRect(x + 30, L.railY - 5, lw - 60, 5); ctx.fillRect(x + 30, L.railY + L.railH, lw - 60, 5);
      ctx.fillStyle = '#c49a52'; ctx.fillRect(x + 34, L.railY + 6, lw - 68, 2); ctx.fillRect(x + 34, L.railY + L.railH - 8, lw - 68, 2);
      for (let k = 0; k < 7; k++) {
        ctx.fillStyle = '#e3bf73'; ctx.beginPath();
        ctx.arc(x + 50 + k * ((lw - 100) / 6), L.railY + L.railH / 2, 3.2, 0, TAU); ctx.fill();
      }
      // 绦环板（裙板）
      const py = L.panelY;
      const pgrad = ctx.createLinearGradient(0, py, 0, py + L.panelH);
      pgrad.addColorStop(0, '#751810'); pgrad.addColorStop(1, '#61120d');
      ctx.fillStyle = pgrad; ctx.fillRect(x + 30, py, lw - 60, L.panelH);
      ctx.strokeStyle = '#3e0d09'; ctx.lineWidth = 10; ctx.strokeRect(x + 30, py, lw - 60, L.panelH);
      ctx.strokeStyle = '#c0954c'; ctx.lineWidth = 3; ctx.strokeRect(x + 46, py + 16, lw - 92, L.panelH - 32);
      ctx.strokeStyle = 'rgba(185,138,62,.45)'; ctx.lineWidth = 1.5; ctx.strokeRect(x + 58, py + 28, lw - 116, L.panelH - 56);
      // 裙板云龙团花
      const cx = x + lw / 2, cy = py + L.panelH / 2;
      const mg = ctx.createRadialGradient(cx - 14, cy - 18, 4, cx, cy, 84);
      mg.addColorStop(0, '#f4d78f'); mg.addColorStop(0.45, '#d3a54c'); mg.addColorStop(1, '#8e6328');
      ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(cx, cy, 78, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#5e360f'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(cx, cy, 78, 0, TAU); ctx.stroke();
      ctx.fillStyle = '#7a1c12'; ctx.beginPath(); ctx.arc(cx, cy, 58, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#e1bc6b'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      spiral(ctx, cx, cy, 46, 6, 2.1, 0.5, 1);
      spiral(ctx, cx, cy, 46, 6, 2.1, 0.5 + Math.PI, -1);
      ctx.beginPath(); ctx.arc(cx, cy, 9, 0, TAU); ctx.fillStyle = '#e8c575'; ctx.fill();
      // 四角云纹
      ctx.strokeStyle = 'rgba(205,164,87,.8)'; ctx.lineWidth = 3;
      const corners = [[x + 70, py + 40, 1, 1], [x + lw - 70, py + 40, -1, 1], [x + 70, py + L.panelH - 40, 1, -1], [x + lw - 70, py + L.panelH - 40, -1, -1]];
      for (const c of corners) spiral(ctx, c[0], c[1], 20, 2, 1.5, 0, c[2] * c[3]);
      // 拉手（靠近门缝）
      const hx = li === 0 ? x + lw - 28 : x + 28;
      ctx.strokeStyle = '#e6c273'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(hx, 562, 22, 0, TAU); ctx.stroke();
      ctx.fillStyle = '#d2a650'; ctx.beginPath(); ctx.arc(hx, 538, 11, 0, TAU); ctx.fill();
      ctx.fillStyle = '#5b3a14'; ctx.beginPath(); ctx.arc(hx, 562, 17, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#f0d28a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(hx, 562, 22, -1.9, -0.4); ctx.stroke();
    }
    // 两扇之间的深缝
    ctx.fillStyle = '#160403'; ctx.fillRect(w / 2 - L.gap / 2, 24, L.gap, 976);
    ctx.fillStyle = 'rgba(199,153,76,.5)'; ctx.fillRect(w / 2 - 1, 60, 2, 904);
  }

  function drawHallDoorHeight(ctx, w, ht) {
    ctx.fillStyle = gray(0.22); ctx.fillRect(0, 0, w, ht);
    const L = DOOR_LAYOUT;
    const leaves = [{ x: L.mx }, { x: L.mx + L.leafW + L.gap }];
    for (let li = 0; li < leaves.length; li++) {
      const x = leaves[li].x, lw = L.leafW;
      ctx.fillStyle = gray(0.48); ctx.fillRect(x, 20, lw, 984);
      ctx.strokeStyle = gray(0.86); ctx.lineWidth = 16; ctx.strokeRect(x + 10, 30, lw - 20, 964);
      ctx.strokeStyle = gray(0.74); ctx.lineWidth = 3; ctx.strokeRect(x + 22, 42, lw - 44, 940);
      const ix = x + 34, iw = lw - 68;
      ctx.fillStyle = gray(0.18); ctx.fillRect(ix, L.iy, iw, L.ih);
      ctx.save(); ctx.beginPath(); ctx.rect(ix, L.iy, iw, L.ih); ctx.clip();
      ctx.strokeStyle = gray(0.84); ctx.lineWidth = 5;
      for (let k = -L.ih; k < iw + L.ih; k += 36) {
        ctx.beginPath(); ctx.moveTo(ix + k, L.iy); ctx.lineTo(ix + k + L.ih, L.iy + L.ih); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ix + k, L.iy + L.ih); ctx.lineTo(ix + k + L.ih, L.iy); ctx.stroke();
      }
      ctx.strokeStyle = gray(0.94);
      for (let k = 0; k <= 4; k++) {
        const yy = L.iy + (k / 4) * L.ih; ctx.fillStyle = gray(0.92); ctx.fillRect(ix, yy - 4, iw, 8);
      }
      for (let k = 0; k <= 2; k++) {
        const xx = ix + (k / 2) * iw; ctx.fillStyle = gray(0.92); ctx.fillRect(xx - 4, L.iy, 8, L.ih);
      }
      ctx.restore();
      ctx.strokeStyle = gray(0.9); ctx.lineWidth = 12; ctx.strokeRect(ix, L.iy, iw, L.ih);
      ctx.strokeStyle = gray(0.62); ctx.lineWidth = 3; ctx.strokeRect(ix + 8, L.iy + 8, iw - 16, L.ih - 16);
      ctx.fillStyle = gray(0.8); ctx.fillRect(x + 30, L.railY, lw - 60, L.railH);
      ctx.fillStyle = gray(0.38); ctx.fillRect(x + 30, L.railY - 5, lw - 60, 5); ctx.fillRect(x + 30, L.railY + L.railH, lw - 60, 5);
      ctx.strokeStyle = gray(0.88); ctx.lineWidth = 3; ctx.strokeRect(x + 30, L.panelY, lw - 60, L.panelH);
      ctx.strokeStyle = gray(0.62); ctx.strokeRect(x + 46, L.panelY + 16, lw - 92, L.panelH - 32);
      const cx = x + lw / 2, cy = L.panelY + L.panelH / 2;
      ctx.fillStyle = gray(0.26); ctx.beginPath(); ctx.arc(cx, cy, 78, 0, TAU); ctx.fill();
      ctx.strokeStyle = gray(0.95); ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(cx, cy, 78, 0, TAU); ctx.stroke();
      ctx.fillStyle = gray(0.6); ctx.beginPath(); ctx.arc(cx, cy, 58, 0, TAU); ctx.fill();
      ctx.strokeStyle = gray(0.95); ctx.lineWidth = 4;
      spiral(ctx, cx, cy, 46, 6, 2.1, 0.5, 1);
      spiral(ctx, cx, cy, 46, 6, 2.1, 0.5 + Math.PI, -1);
      ctx.fillStyle = gray(0.95); ctx.beginPath(); ctx.arc(cx, cy, 9, 0, TAU); ctx.fill();
      const hx = li === 0 ? x + lw - 28 : x + 28;
      ctx.strokeStyle = gray(0.97); ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(hx, 562, 22, 0, TAU); ctx.stroke();
      ctx.fillStyle = gray(0.9); ctx.beginPath(); ctx.arc(hx, 538, 11, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = gray(0.05); ctx.fillRect(w / 2 - L.gap / 2, 24, L.gap, 976);
  }

  /* ---------- 板门（宫门） ---------- */
  function drawGateColor(ctx, w, ht) {
    ctx.fillStyle = '#220706'; ctx.fillRect(0, 0, w, ht);
    const leaves = [{ x: 22, w: 228 }, { x: 262, w: 228 }];
    for (let li = 0; li < 2; li++) {
      const { x, w: lw } = leaves[li];
      const g = ctx.createLinearGradient(0, 20, 0, 1004);
      g.addColorStop(0, '#7c1a12'); g.addColorStop(0.5, '#69140f'); g.addColorStop(1, '#50100c');
      ctx.fillStyle = g; ctx.fillRect(x, 20, lw, 984);
      ctx.strokeStyle = '#350b08'; ctx.lineWidth = 20; ctx.strokeRect(x + 12, 32, lw - 24, 960);
      ctx.strokeStyle = '#b78a40'; ctx.lineWidth = 4; ctx.strokeRect(x + 28, 48, lw - 56, 928);
      // 四周金线
      ctx.strokeStyle = 'rgba(197,152,76,.65)'; ctx.lineWidth = 2; ctx.strokeRect(x + 40, 60, lw - 80, 904);
      // 门钉 5 列 × 8 行
      const rows = [128, 226, 324, 422, 600, 698, 796, 894];
      for (let r = 0; r < rows.length; r++) {
        for (let c = 0; c < 5; c++) {
          const cx = x + lw / 2 + (c - 2) * 39;
          const cy = rows[r];
          const sg = ctx.createRadialGradient(cx - 5, cy - 6, 1, cx, cy, 16);
          sg.addColorStop(0, '#ffeeb8'); sg.addColorStop(0.4, '#d8aa4e'); sg.addColorStop(1, '#7a4f19');
          ctx.fillStyle = 'rgba(20,4,3,.65)';
          ctx.beginPath(); ctx.arc(cx + 2, cy + 3, 14, 0, TAU); ctx.fill();
          ctx.fillStyle = sg;
          ctx.beginPath(); ctx.arc(cx, cy, 14, 0, TAU); ctx.fill();
        }
      }
      // 铺首衔环
      const hx = li === 0 ? x + lw - 46 : x + 46, hy = 512;
      const hg = ctx.createRadialGradient(hx - 6, hy - 8, 2, hx, hy, 40);
      hg.addColorStop(0, '#ffe9b0'); hg.addColorStop(0.5, '#cfa044'); hg.addColorStop(1, '#774a16');
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(hx, hy, 38, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#3d2208'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(hx, hy, 38, 0, TAU); ctx.stroke();
      ctx.fillStyle = '#5b3a12';
      ctx.beginPath(); ctx.arc(hx - 8, hy - 4, 5, 0, TAU); ctx.arc(hx + 8, hy - 4, 5, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#e2bd6d'; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(hx, hy + 12, 27, 0.15, Math.PI - 0.15); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,240,190,.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(hx, hy + 12, 27, 0.4, 1.5); ctx.stroke();
    }
    ctx.fillStyle = '#120302'; ctx.fillRect(w / 2 - 6, 24, 12, 976);
  }
  function drawGateHeight(ctx, w, ht) {
    ctx.fillStyle = gray(0.22); ctx.fillRect(0, 0, w, ht);
    const leaves = [{ x: 22, w: 228 }, { x: 262, w: 228 }];
    for (let li = 0; li < 2; li++) {
      const { x, w: lw } = leaves[li];
      ctx.fillStyle = gray(0.44); ctx.fillRect(x, 20, lw, 984);
      ctx.strokeStyle = gray(0.88); ctx.lineWidth = 20; ctx.strokeRect(x + 12, 32, lw - 24, 960);
      ctx.strokeStyle = gray(0.66); ctx.lineWidth = 4; ctx.strokeRect(x + 28, 48, lw - 56, 928);
      const rows = [128, 226, 324, 422, 600, 698, 796, 894];
      for (let r = 0; r < rows.length; r++) {
        for (let c = 0; c < 5; c++) {
          const cx = x + lw / 2 + (c - 2) * 39, cy = rows[r];
          const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 15);
          rg.addColorStop(0, gray(1.0)); rg.addColorStop(0.7, gray(0.82)); rg.addColorStop(1, gray(0.45));
          ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(cx, cy, 15, 0, TAU); ctx.fill();
        }
      }
      const hx = li === 0 ? x + lw - 46 : x + 46, hy = 512;
      ctx.fillStyle = gray(0.78); ctx.beginPath(); ctx.arc(hx, hy, 38, 0, TAU); ctx.fill();
      ctx.strokeStyle = gray(0.98); ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(hx, hy + 12, 27, 0.15, Math.PI - 0.15); ctx.stroke();
      ctx.fillStyle = gray(0.25); ctx.beginPath(); ctx.arc(hx, hy, 14, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = gray(0.05); ctx.fillRect(w / 2 - 6, 24, 12, 976);
  }

  /* ---------- 菱花槛窗 ---------- */
  function drawWindowColor(ctx, w, ht) {
    const bg = ctx.createLinearGradient(0, 0, 0, ht);
    bg.addColorStop(0, '#b08c5a'); bg.addColorStop(0.5, '#a27e4e'); bg.addColorStop(1, '#8d6a40');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, ht);
    const rng = MP.rng(4242);
    for (let k = 0; k < 40; k++) {
      ctx.fillStyle = 'rgba(80,42,20,' + (0.025 + rng() * 0.05) + ')';
      ctx.beginPath(); ctx.arc(rng() * w, rng() * ht, 10 + rng() * 46, 0, TAU); ctx.fill();
    }
    ctx.save();
    ctx.beginPath(); ctx.rect(36, 36, w - 72, ht - 72); ctx.clip();
    for (let k = -ht; k < w + ht; k += 40) {
      ctx.strokeStyle = '#4a120c'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k + ht, ht); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(k, ht); ctx.lineTo(k + ht, 0); ctx.stroke();
      ctx.strokeStyle = 'rgba(126,47,27,.9)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(k + 2, 0); ctx.lineTo(k + ht + 2, ht); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(k + 2, ht); ctx.lineTo(k + ht + 2, 0); ctx.stroke();
    }
    ctx.restore();
    // 主框
    ctx.fillStyle = '#5a160f';
    ctx.fillRect(0, 0, w, 32); ctx.fillRect(0, ht - 32, w, 32); ctx.fillRect(0, 0, 32, ht); ctx.fillRect(w - 32, 0, 32, ht);
    ctx.fillRect(0, 0, w, 36); ctx.fillRect(0, ht - 36, w, 36); ctx.fillRect(0, 0, 36, ht); ctx.fillRect(w - 36, 0, 36, ht);
    ctx.strokeStyle = '#3e0d09'; ctx.lineWidth = 12; ctx.strokeRect(24, 24, w - 48, ht - 48);
    ctx.strokeStyle = '#c1974e'; ctx.lineWidth = 3.5; ctx.strokeRect(38, 38, w - 76, ht - 76);
    ctx.strokeStyle = 'rgba(224,183,105,.55)'; ctx.lineWidth = 1.5; ctx.strokeRect(47, 47, w - 94, ht - 94);
    // 角花
    ctx.strokeStyle = 'rgba(213,172,96,.9)'; ctx.lineWidth = 3;
    const cs = [[68, 68, 1, 1], [w - 68, 68, -1, 1], [68, ht - 68, 1, -1], [w - 68, ht - 68, -1, -1]];
    for (const c of cs) spiral(ctx, c[0], c[1], 22, 2, 1.35, 0, c[2] * c[3]);
  }
  function drawWindowHeight(ctx, w, ht) {
    ctx.fillStyle = gray(0.2); ctx.fillRect(0, 0, w, ht);
    ctx.save(); ctx.beginPath(); ctx.rect(36, 36, w - 72, ht - 72); ctx.clip();
    ctx.strokeStyle = gray(0.85); ctx.lineWidth = 5;
    for (let k = -ht; k < w + ht; k += 40) {
      ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k + ht, ht); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(k, ht); ctx.lineTo(k + ht, 0); ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = gray(0.86); ctx.fillRect(0, 0, w, 36); ctx.fillRect(0, ht - 36, w, 36); ctx.fillRect(0, 0, 36, ht); ctx.fillRect(w - 36, 0, 36, ht);
    ctx.strokeStyle = gray(0.95); ctx.lineWidth = 12; ctx.strokeRect(24, 24, w - 48, ht - 48);
    ctx.strokeStyle = gray(0.7); ctx.lineWidth = 3; ctx.strokeRect(40, 40, w - 80, ht - 80);
    ctx.strokeStyle = gray(0.7); ctx.lineWidth = 3;
    const cs = [[68, 68, 1, 1], [w - 68, 68, -1, 1], [68, ht - 68, 1, -1], [w - 68, ht - 68, -1, -1]];
    for (const c of cs) spiral(ctx, c[0], c[1], 22, 2, 1.35, 0, c[2] * c[3]);
  }

  /* ---------- 匾额 ---------- */
  function drawPlaque(ctx, w, ht, chars, vertical) {
    const bg = ctx.createLinearGradient(0, 0, 0, ht);
    bg.addColorStop(0, '#0a1926'); bg.addColorStop(0.5, '#0b2233'); bg.addColorStop(1, '#07131e');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, ht);
    const rng = MP.rng(5521);
    for (let k = 0; k < 240; k++) {
      ctx.fillStyle = 'rgba(195,158,88,' + (0.015 + rng() * 0.025) + ')';
      ctx.beginPath(); ctx.arc(rng() * w, rng() * ht, 1 + rng() * 3, 0, TAU); ctx.fill();
    }
    // 暗金云纹底
    ctx.save();
    ctx.globalAlpha = 0.11; ctx.strokeStyle = '#c7a15b'; ctx.lineWidth = 3;
    for (let k = 0; k < 8; k++) {
      spiral(ctx, 80 + (k % 3) * 170 + (k % 2) * 30, 130 + (k * 137) % (ht - 200), 55, 6, 2, k, k % 2 ? 1 : -1);
    }
    ctx.restore();
    // 金边
    ctx.strokeStyle = '#8b6527'; ctx.lineWidth = 28; ctx.strokeRect(14, 14, w - 28, ht - 28);
    ctx.strokeStyle = '#d9b168'; ctx.lineWidth = 8; ctx.strokeRect(28, 28, w - 56, ht - 56);
    ctx.strokeStyle = '#6e4b17'; ctx.lineWidth = 5; ctx.strokeRect(46, 46, w - 92, ht - 92);
    ctx.strokeStyle = 'rgba(241,212,140,.7)'; ctx.lineWidth = 2.5; ctx.strokeRect(54, 54, w - 108, ht - 108);
    // 角饰
    ctx.strokeStyle = '#d2a95e'; ctx.lineWidth = 5;
    const pts = [[80, 80], [w - 80, 80], [80, ht - 80], [w - 80, ht - 80]];
    for (const p of pts) {
      ctx.beginPath(); ctx.arc(p[0], p[1], 18, 0, TAU); ctx.stroke();
      ctx.fillStyle = '#d2a95e'; ctx.beginPath(); ctx.arc(p[0], p[1], 5, 0, TAU); ctx.fill();
    }
    const grad = ctx.createLinearGradient(0, 100, 0, ht - 100);
    grad.addColorStop(0, '#f7dc92'); grad.addColorStop(0.45, '#e6bf6e'); grad.addColorStop(1, '#a9782e');
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (vertical) {
      const n = chars.length;
      const size = Math.min(w * 0.46, (ht - 160) / n * 0.8);
      ctx.font = 'bold ' + Math.round(size) + 'px "Songti SC", "STSong", "SimSun", "Noto Serif CJK SC", serif';
      for (let i = 0; i < n; i++) {
        const cy = 90 + (ht - 180) * ((i + 0.5) / n);
        ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 14; ctx.shadowOffsetX = 4; ctx.shadowOffsetY = 8;
        ctx.fillStyle = grad;
        ctx.fillText(chars[i], w / 2, cy + 4);
        ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
        ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,236,180,.32)';
        ctx.strokeText(chars[i], w / 2, cy + 4);
      }
    } else {
      const n = chars.length;
      const size = Math.min(ht * 0.62, w / (n + 0.6) * 0.9);
      ctx.font = 'bold ' + Math.round(size) + 'px "Songti SC", "STSong", "SimSun", "Noto Serif CJK SC", serif';
      for (let i = 0; i < n; i++) {
        const cx = w * ((i + 0.5) / n);
        ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 14; ctx.shadowOffsetX = 4; ctx.shadowOffsetY = 8;
        ctx.fillStyle = grad;
        ctx.fillText(chars[i], cx, ht / 2 + 8);
        ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
        ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,236,180,.32)';
        ctx.strokeText(chars[i], cx, ht / 2 + 8);
      }
    }
  }

  /* ---------- 丹陛石：云龙海水浮雕 ---------- */
  function drawDragonHeight(ctx, w, ht) {
    ctx.fillStyle = gray(0.16); ctx.fillRect(0, 0, w, ht);
    // 边框
    ctx.strokeStyle = gray(0.80); ctx.lineWidth = 24; ctx.strokeRect(24, 24, w - 48, ht - 48);
    ctx.strokeStyle = gray(0.48); ctx.lineWidth = 7; ctx.strokeRect(56, 56, w - 112, ht - 112);
    ctx.strokeStyle = gray(0.70); ctx.lineWidth = 6; ctx.strokeRect(76, 76, w - 152, ht - 152);
    // 边框联珠
    ctx.fillStyle = gray(0.90);
    for (let y = 120; y < ht - 100; y += 78) {
      for (const x of [42, w - 42]) { ctx.beginPath(); ctx.arc(x, y, 7, 0, TAU); ctx.fill(); }
    }
    ctx.fillStyle = gray(0.28);
    for (let y = 120; y < ht - 100; y += 78) {
      for (const x of [42, w - 42]) { ctx.beginPath(); ctx.arc(x, y, 3, 0, TAU); ctx.fill(); }
    }
    // 海水江崖（底部）
    for (let row = 0; row < 5; row++) {
      const y0 = 938 - row * 35;
      ctx.strokeStyle = gray(0.55 + row * 0.075); ctx.lineWidth = 15; ctx.lineCap = 'round';
      for (let k = 0; k < 7; k++) {
        const cx = 20 + k * 86 + (row % 2) * 43;
        ctx.beginPath(); ctx.arc(cx, y0, 43, Math.PI, TAU); ctx.stroke();
      }
    }
    ctx.fillStyle = gray(0.72);
    for (let k = 0; k < 9; k++) {
      const x = 90 + k * 43;
      ctx.beginPath();
      ctx.moveTo(x, 790 - (k % 2) * 22); ctx.lineTo(x + 28, 820); ctx.lineTo(x - 28, 820); ctx.closePath(); ctx.fill();
    }
    // 云纹
    const clouds = [
      [128, 230, 54, 4, 0.1, 1], [384, 300, 46, 4, 0.8, -1], [118, 520, 58, 5, 0.4, 1],
      [398, 650, 50, 4, 0.2, -1], [118, 728, 44, 4, 0.7, 1], [392, 170, 34, 4, 0.6, -1], [364, 808, 36, 4, 0.5, 1],
    ];
    for (const [cx, cy, r, lw, rot, dir] of clouds) {
      ctx.strokeStyle = gray(0.70); ctx.lineWidth = 16; ctx.lineCap = 'round';
      spiral(ctx, cx, cy, r, 6, 2.25, rot, dir);
      ctx.lineWidth = 13;
      ctx.beginPath(); ctx.moveTo(cx + dir * r * 0.9, cy + 8);
      ctx.bezierCurveTo(cx + dir * (r + 42), cy - 24, cx + dir * (r + 26), cy + r * 0.85, cx + dir * (r - 22), cy + r * 0.55);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(cx - dir * r * 0.55, cy - r * 0.5, r * 0.45, 0.2, Math.PI * 1.25); ctx.stroke();
    }
    // 火珠
    ctx.fillStyle = gray(0.88); ctx.beginPath(); ctx.arc(256, 152, 26, 0, TAU); ctx.fill();
    ctx.strokeStyle = gray(0.68); ctx.lineWidth = 11;
    for (let k = 0; k < 7; k++) {
      const a = -Math.PI * 0.5 + (k - 3) * 0.42;
      ctx.beginPath(); ctx.moveTo(256 + Math.cos(a) * 34, 152 + Math.sin(a) * 34);
      ctx.lineTo(256 + Math.cos(a) * 58, 152 + Math.sin(a) * 58); ctx.stroke();
    }
    // 龙身中心线
    const N = 40;
    const body = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const y = 872 - t * 630;
      const x = 256 + Math.sin(t * Math.PI * 2.35 + 0.35) * 94 * (0.52 + 0.48 * Math.sin(t * Math.PI));
      const rad = 26 + 10 * Math.sin(t * Math.PI);
      body.push({ x, y, rad, t });
    }
    // 龙身（先粗描边，再内芯）
    ctx.fillStyle = gray(0.42);
    for (let i = 0; i < N; i++) {
      const a = body[i], b = body[i + 1];
      for (let s = 0; s < 10; s++) {
        const k = s / 10;
        ctx.beginPath(); ctx.arc(lerp(a.x, b.x, k), lerp(a.y, b.y, k), lerp(a.rad, b.rad, k) + 8, 0, TAU); ctx.fill();
      }
    }
    ctx.fillStyle = gray(0.78);
    for (let i = 0; i < N; i++) {
      const a = body[i], b = body[i + 1];
      for (let s = 0; s < 10; s++) {
        const k = s / 10;
        ctx.beginPath(); ctx.arc(lerp(a.x, b.x, k), lerp(a.y, b.y, k), lerp(a.rad, b.rad, k), 0, TAU); ctx.fill();
      }
    }
    // 鳞片
    ctx.strokeStyle = gray(0.96); ctx.lineWidth = 4;
    for (let i = 2; i < N - 1; i += 2) {
      const p = body[i];
      for (let j = -1; j <= 1; j++) {
        ctx.beginPath(); ctx.arc(p.x + j * p.rad * 0.55, p.y + p.rad * 0.15, p.rad * 0.45, 0.2, Math.PI - 0.2); ctx.stroke();
      }
    }
    // 背鳍
    for (let i = 3; i < N - 2; i += 3) {
      const p = body[i];
      const a = body[i + 1], b = body[i - 1];
      const dx = a.x - b.x, dy = a.y - b.y;
      const l = Math.hypot(dx, dy) || 1;
      const nx = -dy / l, ny = dx / l;
      ctx.fillStyle = gray(0.9);
      ctx.beginPath();
      ctx.moveTo(p.x + nx * p.rad * 0.8, p.y + ny * p.rad * 0.8);
      ctx.lineTo(p.x + nx * (p.rad + 24) + dx * 0.25, p.y + ny * (p.rad + 24) + dy * 0.25);
      ctx.lineTo(p.x + dx * 0.25 + nx * p.rad * 0.6, p.y + dy * 0.25 + ny * p.rad * 0.6);
      ctx.closePath(); ctx.fill();
    }
    // 四足（前二后二，从龙身向外伸展）
    const legs = [[8, 1], [14, -1], [24, 1], [30, -1]];
    for (const [idx, dir] of legs) {
      const p = body[idx];
      const sx = p.x + dir * p.rad * 0.8, sy = p.y;
      const ex = sx + dir * 62, ey = sy + 38;
      ctx.strokeStyle = gray(0.72); ctx.lineWidth = 20; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(sx + dir * 40, sy + 8, ex, ey); ctx.stroke();
      ctx.lineWidth = 10;
      for (let c = -1; c <= 1; c++) {
        ctx.beginPath(); ctx.moveTo(ex, ey);
        ctx.quadraticCurveTo(ex + dir * (24 + c * 9), ey + 20, ex + dir * (32 + c * 20), ey + 38 + c * 8);
        ctx.stroke();
      }
    }
    // 龙头
    const h0 = body[N];
    const hx = h0.x - 14, hy = h0.y - 6;
    ctx.fillStyle = gray(0.42); ctx.beginPath(); ctx.ellipse(hx + 3, hy + 5, 56, 44, -0.25, 0, TAU); ctx.fill();
    ctx.fillStyle = gray(0.82); ctx.beginPath(); ctx.ellipse(hx, hy, 54, 42, -0.25, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(hx - 52, hy + 14, 34, 24, 0.15, 0, TAU); ctx.fill(); // 吻部
    // 角
    ctx.strokeStyle = gray(0.92); ctx.lineWidth = 13; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(hx + 10, hy - 32); ctx.quadraticCurveTo(hx + 36, hy - 70, hx + 8, hy - 88); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx - 20, hy - 30); ctx.quadraticCurveTo(hx - 6, hy - 70, hx - 36, hy - 82); ctx.stroke();
    // 鬃毛
    ctx.strokeStyle = gray(0.7); ctx.lineWidth = 9;
    for (let k = 0; k < 5; k++) {
      ctx.beginPath(); ctx.moveTo(hx + 30, hy - 20 + k * 13);
      ctx.quadraticCurveTo(hx + 70, hy - 42 + k * 18, hx + 86, hy - 10 + k * 24); ctx.stroke();
    }
    // 眼、须
    ctx.fillStyle = gray(0.14);
    ctx.beginPath(); ctx.arc(hx - 18, hy - 8, 7, 0, TAU); ctx.fill();
    ctx.strokeStyle = gray(0.95); ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(hx - 80, hy + 10); ctx.quadraticCurveTo(hx - 112, hy + 2, hx - 122, hy - 16); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx - 78, hy + 22); ctx.quadraticCurveTo(hx - 104, hy + 34, hx - 126, hy + 24); ctx.stroke();
    // 龙尾
    const tail = body[0];
    ctx.strokeStyle = gray(0.75); ctx.lineWidth = 20;
    ctx.beginPath(); ctx.moveTo(tail.x, tail.y + 10);
    ctx.quadraticCurveTo(tail.x + 60, tail.y + 40, tail.x + 82, tail.y - 8); ctx.stroke();
    ctx.lineWidth = 12;
    ctx.beginPath(); ctx.moveTo(tail.x + 62, tail.y + 24); ctx.quadraticCurveTo(tail.x + 84, tail.y + 34, tail.x + 100, tail.y + 18); ctx.stroke();
  }

  function makeDragonRamp() {
    const w = 512, ht = 1024;
    const hc = makeCanvas(w, ht), hctx = hc.getContext('2d');
    drawDragonHeight(hctx, w, ht);
    const data = hctx.getImageData(0, 0, w, ht).data;
    const h = new Float32Array(w * ht);
    for (let i = 0; i < w * ht; i++) h[i] = data[i * 4] / 255;
    const hb = blurHeight(h, w, ht, 2);
    return reliefToMarble(hb, w, ht, 5.5, 733);
  }

  /* ============================================================
     上传到 WebGL
     ============================================================ */
  function upload(gl, w, ht, data, srgb, wrap, hasMips) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, w, ht, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    if (hasMips !== false) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap === 'clamp' ? gl.CLAMP_TO_EDGE : gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap === 'clamp' ? gl.CLAMP_TO_EDGE : gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, hasMips !== false ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return tex;
  }

  function createTextureSet(gl) {
    const set = {};
    function addPair(name, obj, opts) {
      const o = opts || {};
      const wrap = o.wrap || 'repeat';
      set[name] = upload(gl, obj.w, obj.h, obj.albedo, true, wrap);
      if (obj.normal) set[name + 'N'] = upload(gl, obj.w, obj.h, obj.normal, false, wrap);
    }

    addPair('marble', texMarble());
    addPair('marbleCarved', texMarbleCarved());
    addPair('floor', texFloor());
    addPair('earth', texEarth());
    addPair('roof', texRoof());
    addPair('redWall', texRedWall());
    addPair('painted', texPainted());
    addPair('lacquer', texLacquer());
    addPair('gold', texGold());
    addPair('bronze', texBronze());
    addPair('foliage', texFoliage());
    addPair('lantern', texLantern());

    addPair('doorHall', fromCanvasPair(512, 1024, drawHallDoorColor, drawHallDoorHeight, 3.0, 1), { wrap: 'clamp' });
    addPair('doorGate', fromCanvasPair(512, 1024, drawGateColor, drawGateHeight, 3.0, 1), { wrap: 'clamp' });
    addPair('window', fromCanvasPair(512, 512, drawWindowColor, drawWindowHeight, 2.6, 1), { wrap: 'clamp' });
    addPair('plaqueMain', fromCanvasPair(512, 1024, (c, w, h) => drawPlaque(c, w, h, ['奉', '天', '殿'], true), (c, w, h) => { c.fillStyle = gray(0.5); c.fillRect(0, 0, w, h); }, 1), { wrap: 'clamp' });
    addPair('plaqueGate', fromCanvasPair(1024, 384, (c, w, h) => drawPlaque(c, w, h, ['端', '门'], false), (c, w, h) => { c.fillStyle = gray(0.5); c.fillRect(0, 0, w, h); }, 1), { wrap: 'clamp' });
    addPair('dragonRamp', makeDragonRamp(), { wrap: 'clamp' });

    // 兜底白图与平法线
    const white = new Uint8Array([255, 255, 255, 255]);
    const flatN = new Uint8Array([128, 128, 255, 255]);
    set._white = upload(gl, 1, 1, white, false, 'repeat');
    set._flatN = upload(gl, 1, 1, flatN, false, 'repeat');
    return set;
  }

  /* ============================================================
     材质定义
     ============================================================ */
  const C = hexToLinear;
  const MATERIAL_DEFS = {
    marble: { color: [1, 1, 1], roughness: 0.7, metalness: 0.0, tex: 'marble', nrm: 'marbleN', uv: [0.3, 0.3], normalStrength: 1.0 },
    marbleCarved: { color: [1, 1, 1], roughness: 0.66, metalness: 0.0, tex: 'marbleCarved', nrm: 'marbleCarvedN', uv: [0.42, 0.42], normalStrength: 1.15 },
    floor: { color: [1, 1, 1], roughness: 0.86, metalness: 0.0, tex: 'floor', nrm: 'floorN', uv: [0.25, 0.25], normalStrength: 1.0 },
    earth: { color: [1, 1, 1], roughness: 0.96, metalness: 0.0, tex: 'earth', nrm: 'earthN', uv: [0.018, 0.018], normalStrength: 0.8 },
    roof: { color: [1, 1, 1], roughness: 0.24, metalness: 0.0, tex: 'roof', nrm: 'roofN', uv: [0.4167, 0.4167], normalStrength: 0.75 },
    roofRib: { color: [1.07, 1.0, 0.9], roughness: 0.2, metalness: 0.0, tex: 'roof', nrm: 'roofN', uv: [0.7, 0.7], normalStrength: 0.6 },
    ridgeGold: { color: C('#d69f3a'), roughness: 0.26, metalness: 0.15, tex: 'gold', nrm: 'goldN', uv: [0.6, 0.6], normalStrength: 0.8 },
    gold: { color: C('#dab05a'), roughness: 0.24, metalness: 1.0, tex: 'gold', nrm: 'goldN', uv: [0.8, 0.8], normalStrength: 0.6 },
    bronze: { color: [1, 1, 1], roughness: 0.42, metalness: 0.72, tex: 'bronze', nrm: 'bronzeN', uv: [0.55, 0.55], normalStrength: 1.0 },
    redWall: { color: [1, 1, 1], roughness: 0.82, metalness: 0.0, tex: 'redWall', nrm: 'redWallN', uv: [0.3, 0.3], normalStrength: 1.0 },
    painted: { color: [1, 1, 1], roughness: 0.5, metalness: 0.0, tex: 'painted', nrm: 'paintedN', uv: [0.65, 0.65], normalStrength: 0.9 },
    lacquer: { color: [1, 1, 1], roughness: 0.32, metalness: 0.0, tex: 'lacquer', nrm: 'lacquerN', uv: [0.55, 0.55], normalStrength: 0.85 },
    doorHall: { color: [1, 1, 1], roughness: 0.44, metalness: 0.0, tex: 'doorHall', nrm: 'doorHallN', uv: [1, 1], normalStrength: 1.0 },
    doorGate: { color: [1, 1, 1], roughness: 0.46, metalness: 0.0, tex: 'doorGate', nrm: 'doorGateN', uv: [1, 1], normalStrength: 1.0 },
    window: { color: [1, 1, 1], roughness: 0.46, metalness: 0.0, tex: 'window', nrm: 'windowN', uv: [1, 1], normalStrength: 0.9, emissive: [0.035, 0.015, 0.004] },
    plaqueMain: { color: [1, 1, 1], roughness: 0.36, metalness: 0.15, tex: 'plaqueMain', nrm: 'plaqueMainN', uv: [1, 1], normalStrength: 0.4, emissive: [0.025, 0.018, 0.006] },
    plaqueGate: { color: [1, 1, 1], roughness: 0.36, metalness: 0.15, tex: 'plaqueGate', nrm: 'plaqueGateN', uv: [1, 1], normalStrength: 0.4, emissive: [0.025, 0.018, 0.006] },
    dragonRamp: { color: [1, 1, 1], roughness: 0.7, metalness: 0.0, tex: 'dragonRamp', nrm: 'dragonRampN', uv: [1, 1], normalStrength: 1.25 },
    roofUnder: { color: C('#45201a'), roughness: 0.86, metalness: 0.0 },
    eaveFascia: { color: C('#7b3a2a'), roughness: 0.55, metalness: 0.0, tex: 'painted', nrm: 'paintedN', uv: [0.8, 0.8], normalStrength: 0.8 },
    ink: { color: [0.02, 0.014, 0.011], roughness: 0.8, metalness: 0.0 },
    lantern: { color: [1, 1, 1], roughness: 0.48, metalness: 0.0, tex: 'lantern', nrm: 'lanternN', uv: [1, 1], normalStrength: 0.6, emissive: [0.22, 0.045, 0.01] },
    ember: { color: [0.22, 0.045, 0.012], roughness: 0.85, metalness: 0.0, emissive: [0.52, 0.115, 0.022] },
    foliage: { color: [1, 1, 1], roughness: 0.93, metalness: 0.0, tex: 'foliage', nrm: 'foliageN', uv: [0.35, 0.35], normalStrength: 1.2, nearCut: 7.0 },
    trunk: { color: C('#7a6048'), roughness: 0.9, metalness: 0.0, tex: 'painted', nrm: 'paintedN', uv: [0.7, 0.7], normalStrength: 1.0, nearCut: 7.0 },
    mountain: { color: [1, 1, 1], roughness: 1.0, metalness: 0.0 },
  };

  MP.createTextureSet = createTextureSet;
  MP.MATERIAL_DEFS = MATERIAL_DEFS;
})(window);
