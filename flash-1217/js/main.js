/* 奉天殿 · 明代宫阙 — WebGL2 渲染器、相机控制与界面交互 */
(function (global) {
  'use strict';
  const MP = global.MP;
  const params = new URLSearchParams(global.location.search);
  const SHOT = params.get('shot') === '1' || params.get('ui') === '0';
  const canvas = document.getElementById('scene');
  const loadingEl = document.getElementById('loading');
  const fallbackEl = document.getElementById('fallback');
  const errorDetailEl = document.getElementById('errorDetail');

  const LOOK = {
    fovY: 37 * Math.PI / 180,
    sunDir: MP.v3.norm([-0.5, 0.36, 0.74]),
    sunColor: [3.95, 3.1, 2.1],
    skyColor: [0.125, 0.215, 0.41],
    groundColor: [0.095, 0.068, 0.05],
    fillColor: [0.14, 0.21, 0.35],
    fogColor: [0.34, 0.4, 0.54],
    fogSunColor: [1.02, 0.53, 0.26],
    fogDensity: 0.00114,
    exposure: 0.98,
    zenith: [0.02, 0.06, 0.17],
    midSky: [0.115, 0.245, 0.5],
    cloudLit: [0.76, 0.5, 0.35],
    cloudShadow: [0.17, 0.21, 0.35],
    sunSkyColor: [1.3, 0.7, 0.36],
  };

  const MIN_DIST = 24;
  const AZ_INIT = 0.62;
  /* 宽屏用长焦般的中景；竖屏/窄屏改用更广的视角，让整座大殿横向完整入画 */
  function computeViewPreset(aspect) {
    const ss = MP.util.smoothstep;
    const narrow = 1 - ss(0.95, 1.3, aspect);
    const halfWidthTan = 28.5 / 78;
    let fovNarrow = 2 * Math.atan(halfWidthTan / Math.max(aspect, 0.2));
    fovNarrow = Math.max(37 * Math.PI / 180, Math.min(80 * Math.PI / 180, fovNarrow));
    const fovY = MP.util.lerp(37 * Math.PI / 180, fovNarrow, narrow);
    const dist = MP.util.lerp(68, 78, narrow);
    const el = MP.util.lerp(0.235, 0.225, narrow);
    const target = [0, MP.util.lerp(10.4, 11.2, narrow), 3.5];
    return { aspect, fovY, dist, el, target, maxDist: Math.max(82, dist * 1.25) };
  }

  /* ============================================================
     着色器
     ============================================================ */
  const MAIN_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUV;
layout(location=3) in vec3 aColor;
uniform mat4 uViewProj;
uniform mat4 uLightVP;
out vec3 vPos;
out vec3 vNormal;
out vec2 vUV;
out vec3 vColor;
out vec4 vShadow;
void main() {
  vec4 wp = vec4(aPos, 1.0);
  vPos = wp.xyz;
  vNormal = aNormal;
  vUV = aUV;
  vColor = aColor;
  vShadow = uLightVP * wp;
  gl_Position = uViewProj * wp;
}`;

  const MAIN_FS = `#version 300 es
precision highp float;
in vec3 vPos;
in vec3 vNormal;
in vec2 vUV;
in vec3 vColor;
in vec4 vShadow;
uniform sampler2D uAlbedo;
uniform sampler2D uNormalMap;
uniform sampler2D uShadowMap;
uniform vec2 uUVScale;
uniform vec3 uBaseColor;
uniform vec3 uEmissive;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uFillColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uFogColor;
uniform vec3 uFogSunColor;
uniform vec3 uCamPos;
uniform float uRoughness;
uniform float uMetalness;
uniform float uNormalStrength;
uniform float uFogDensity;
uniform float uExposure;
uniform float uShadowTexel;
uniform float uShadowBias;
uniform float uTime;
uniform float uNearCut;
out vec4 outColor;
const float PI = 3.14159265359;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
vec3 sampleEnv(vec3 d) {
  float up = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 c = mix(uGroundColor, uSkyColor * 1.5, up);
  float s = max(dot(normalize(d), normalize(uSunDir)), 0.0);
  c += uSunColor * (pow(s, 48.0) * 0.05 + pow(s, 6.0) * 0.018);
  return c;
}
float shadowFactor(vec3 N, vec3 L, float ndl) {
  if (vShadow.w <= 0.0) return 1.0;
  vec3 sc = vShadow.xyz / vShadow.w;
  sc = sc * 0.5 + 0.5;
  if (sc.z >= 1.0 || sc.x <= 0.001 || sc.x >= 0.999 || sc.y <= 0.001 || sc.y >= 0.999) return 1.0;
  float bias = uShadowBias * (1.0 + 2.4 * (1.0 - ndl));
  float sum = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      float d = texture(uShadowMap, sc.xy + vec2(float(x), float(y)) * uShadowTexel * 1.3).r;
      sum += step(sc.z - bias, d);
    }
  }
  return sum / 9.0;
}
void main() {
  if (uNearCut > 0.0 && distance(vPos, uCamPos) < uNearCut) discard;
  vec3 N0 = normalize(vNormal);
  vec2 uv = vUV * uUVScale;
  vec4 albedo = texture(uAlbedo, uv) * vec4(uBaseColor * vColor, 1.0);
  vec3 nTex = texture(uNormalMap, uv).xyz * 2.0 - 1.0;
  nTex.xy *= uNormalStrength;
  vec3 N = N0;
  // 由世界坐标导数构造切线标架，让所有度量 UV 的材质都能使用法线贴图
  vec3 dp1 = dFdx(vPos);
  vec3 dp2 = dFdy(vPos);
  vec2 duv1 = dFdx(uv);
  vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, N0);
  vec3 dp1perp = cross(N0, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-12);
  mat3 TBN = mat3(T * invmax, B * invmax, N0);
  N = normalize(TBN * nTex);

  vec3 L = normalize(uSunDir);
  vec3 V = normalize(uCamPos - vPos);
  vec3 H = normalize(L + V);
  float NdotL = max(dot(N, L), 0.0);
  float NdotV = max(dot(N, V), 0.001);
  float NdotH = max(dot(N, H), 0.0);
  float VdotH = max(dot(V, H), 0.0);
  float shadow = shadowFactor(N0, L, NdotL);

  float roughness = clamp(uRoughness, 0.045, 1.0);
  float a = roughness * roughness;
  float a2 = a * a;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  float D = a2 / (PI * denom * denom + 1e-5);
  float k = (roughness + 1.0);
  k = k * k / 8.0;
  float G = (NdotL / (NdotL * (1.0 - k) + k)) * (NdotV / (NdotV * (1.0 - k) + k));
  vec3 F0 = mix(vec3(0.04), albedo.rgb, uMetalness);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - VdotH, 5.0);
  vec3 spec = (D * G / (4.0 * NdotL * NdotV + 1e-4)) * F;
  vec3 kd = (1.0 - F) * (1.0 - uMetalness);
  vec3 sun = (kd * albedo.rgb / PI + spec) * uSunColor * NdotL * shadow;

  // 冷色补光，避免背光面死黑
  vec3 fillDir = normalize(vec3(0.62, 0.34, 0.55));
  float fillNdl = max(dot(N, fillDir), 0.0);
  vec3 fill = kd * albedo.rgb / PI * uFillColor * fillNdl * 1.25;

  // 半球环境光 + 反射环境
  vec3 hemi = mix(uGroundColor, uSkyColor, N.y * 0.5 + 0.5);
  vec3 ambient = albedo.rgb * (1.0 - uMetalness) * hemi * 0.62;
  vec3 R = reflect(-V, N);
  vec3 env = sampleEnv(R);
  float fresnel = pow(1.0 - NdotV, 5.0);
  vec3 specAmb = env * (F0 + (1.0 - F0) * fresnel) * (1.0 - roughness * 0.7) * 0.55;

  vec3 color = sun + fill + ambient + specAmb + uEmissive;

  // 距离雾，带一点朝太阳方向的暖色
  vec3 viewVec = vPos - uCamPos;
  float dist = length(viewVec);
  vec3 vdir = viewVec / max(dist, 1e-5);
  float fog = 1.0 - exp(-dist * uFogDensity);
  float sunward = pow(max(dot(vdir, L), 0.0), 4.0);
  vec3 fogCol = mix(uFogColor, uFogSunColor, sunward * 0.7);
  color = mix(color, fogCol, clamp(fog, 0.0, 0.94));

  color = aces(color * uExposure);
  // 轻微提高饱和度与对比，避免 ACES 把朱红与琉璃黄压灰
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(luma), color, 1.035);
  color = clamp(color, 0.0, 1.0);
  color = pow(color, vec3(1.0 / 2.2));
  // 细颗粒：遮住大面积渐变的色带，也带一点胶片感
  float grain = hash12(gl_FragCoord.xy + fract(uTime) * 17.0) - 0.5;
  color += grain * 0.012;
  outColor = vec4(color, 1.0);
}`;

  const SKY_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0);
}`;

  const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform vec3 uCamPos;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uForward;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uFogColor;
uniform vec3 uFogSunColor;
uniform vec3 uZenith;
uniform vec3 uMidSky;
uniform vec3 uCloudLit;
uniform vec3 uCloudShadow;
uniform float uTanHalfFov;
uniform float uAspect;
uniform float uTime;
uniform float uExposure;
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) {
    s += a * vnoise(p);
    p = m * p + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return s;
}
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
void main() {
  float ndcX = vUv.x * 2.0 - 1.0;
  float ndcY = vUv.y * 2.0 - 1.0;
  vec3 dir = normalize(uForward + uRight * (ndcX * uAspect * uTanHalfFov) + uUp * (ndcY * uTanHalfFov));
  vec3 L = normalize(uSunDir);
  float sunAz = max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(L.x, 0.0, L.z))), 0.0);
  vec3 horizon = mix(uFogColor, uFogSunColor, pow(sunAz, 2.6));
  vec3 mid = mix(uMidSky, uMidSky * vec3(1.35, 1.06, 0.78), sunAz);
  // 贴近地平线的一抹暖粉
  horizon = mix(horizon, vec3(0.78, 0.44, 0.4), 0.16 * smoothstep(0.05, 0.75, sunAz) * (1.0 - smoothstep(0.05, 0.24, dir.y)));
  float y = max(dir.y, 0.0);
  vec3 sky = mix(horizon, mid, smoothstep(0.0, 0.2, y));
  sky = mix(sky, uZenith, smoothstep(0.14, 0.85, y));
  if (dir.y < 0.0) sky = mix(horizon, uFogColor * 0.4, smoothstep(0.0, 0.3, -dir.y));

  float sd = max(dot(dir, L), 0.0);
  float horizonFade = smoothstep(0.0, 0.035, dir.y);
  // 低层积云
  vec2 q = dir.xz / (dir.y + 0.13);
  float n1 = fbm(q * 0.68 + vec2(uTime * 0.006, uTime * 0.0025) + vec2(1.3, 5.2));
  float n2 = fbm(q * 1.8 + vec2(-uTime * 0.003, 2.1) + 10.7);
  float shape = n1 + (n2 - 0.5) * 0.3;
  float cover = smoothstep(0.43, 0.66, shape) * horizonFade;
  // 向光方向偏移一点采样，用来近似云体的受光面与背光面
  float n1s = fbm((q + vec2(0.07, -0.04)) * 0.68 + vec2(uTime * 0.006, uTime * 0.0025) + vec2(1.3, 5.2));
  float cloudShade = clamp(0.5 + (n1 - n1s) * 7.0, 0.0, 1.0);
  // 高层薄云
  vec2 q2 = dir.xz / (dir.y + 0.3);
  float wisp = smoothstep(0.48, 0.78, fbm(q2 * 1.2 + vec2(2.7 - uTime * 0.002, 4.4))) * horizonFade;
  float lit = clamp(0.08 + cloudShade * 0.7 + smoothstep(0.32, 0.76, n1) * 0.22 + pow(sunAz, 2.0) * 0.3 + (n2 - 0.5) * 0.14, 0.0, 1.0);
  vec3 cloudCol = mix(uCloudShadow, uCloudLit, lit);
  // 边缘薄处透光
  cloudCol += uCloudLit * (1.0 - cover) * 0.1;
  sky = mix(sky, cloudCol, cover * 0.92);
  sky = mix(sky, uCloudLit * 1.08, wisp * (1.0 - cover * 0.6) * 0.3);

  // 太阳：日轮 + 光晕 + 低角度暖光
  float sunDisc = smoothstep(0.99955, 0.99986, sd);
  float clearSky = 1.0 - cover * 0.7 - wisp * 0.15;
  sky += uSunColor * (sunDisc * 7.0 + pow(sd, 1100.0) * 2.2 + pow(sd, 90.0) * 0.3 + pow(sd, 9.0) * 0.07) * max(clearSky, 0.12);
  // 地平线雾带
  float haze = (1.0 - smoothstep(0.0, 0.045, abs(dir.y))) * 0.2;
  sky = mix(sky, horizon, haze);

  vec3 color = aces(sky * uExposure);
  color = pow(color, vec3(1.0 / 2.2));
  color += (hash21(gl_FragCoord.xy + 13.0) - 0.5) * (1.0 / 255.0);
  outColor = vec4(color, 1.0);
}`;

  const DEPTH_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uLightVP;
void main() { gl_Position = uLightVP * vec4(aPos, 1.0); }`;
  const DEPTH_FS = `#version 300 es
precision highp float;
void main() {}`;

  /* ============================================================
     工具
     ============================================================ */
  function compile(gl, type, src, name) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error('Shader compile failed (' + name + '): ' + log);
    }
    return sh;
  }
  function createProgram(gl, vsSrc, fsSrc, name) {
    const vs = compile(gl, gl.VERTEX_SHADER, vsSrc, name + '.vs');
    const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc, name + '.fs');
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      throw new Error('Program link failed (' + name + '): ' + log);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return prog;
  }
  function uniformLocations(gl, prog, names) {
    const u = {};
    for (const n of names) u[n] = gl.getUniformLocation(prog, n);
    return u;
  }

  /* ============================================================
     入口
     ============================================================ */
  let gl = null;
  let renderer = null;

  function showFallback(msg) {
    if (loadingEl) loadingEl.classList.add('gone');
    if (fallbackEl) fallbackEl.classList.add('show');
    if (errorDetailEl) errorDetailEl.textContent = msg || '';
    console.error('[奉天殿] ' + (msg || 'initialisation failed'));
  }

  function boot() {
    if (SHOT) document.body.classList.add('shot');
    try {
      gl = canvas.getContext('webgl2', {
        antialias: true,
        alpha: false,
        depth: true,
        stencil: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: SHOT,
      });
    } catch (err) {
      gl = null;
    }
    if (!gl) {
      showFallback('此浏览器或设备未启用 WebGL 2。请使用较新版本的 Chrome、Edge、Safari 或 Firefox，并开启硬件加速。');
      return;
    }
    try {
      const t0 = performance.now();
      renderer = createRenderer(gl, params);
      window.__STATS = Object.assign({}, renderer.stats, {
        buildMs: Math.round(performance.now() - t0),
        shadowSize: renderer.shadowSize,
      });
      setupControls(renderer);
      renderer.start();
    } catch (err) {
      console.error(err);
      showFallback((err && err.message) ? err.message : String(err));
    }
  }

  /* ============================================================
     渲染器
     ============================================================ */
  function createRenderer(gl, params) {
    const textures = MP.createTextureSet(gl);
    const scene = MP.buildScene();
    // 材质解析
    const matDefs = MP.MATERIAL_DEFS;
    const matList = {};
    for (const name of Object.keys(matDefs)) {
      const def = matDefs[name];
      matList[name] = {
        name,
        def,
        albedo: textures[def.tex] || textures._white,
        normal: textures[def.nrm] || textures._flatN,
      };
    }
    // 几何上传为 VAO
    const items = [];
    let triangles = 0, vertices = 0;
    for (const [matName, part] of scene.parts) {
      if (!matList[matName]) {
        console.warn('未定义材质：' + matName);
        continue;
      }
      if (!part.idx.length) continue;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const addAttr = (data, loc, size) => {
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      };
      addAttr(part.pos, 0, 3);
      addAttr(part.nor, 1, 3);
      addAttr(part.uv, 2, 2);
      addAttr(part.col, 3, 3);
      const ib = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(part.idx), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      const count = part.idx.length;
      vertices += part.pos.length / 3;
      triangles += count / 3;
      items.push({ mat: matList[matName], vao, count });
    }
    // 按材质排序，减少状态切换
    items.sort((a, b) => (a.mat.name < b.mat.name ? -1 : 1));

    // 程序
    const mainProg = createProgram(gl, MAIN_VS, MAIN_FS, 'main');
    const skyProg = createProgram(gl, SKY_VS, SKY_FS, 'sky');
    const depthProg = createProgram(gl, DEPTH_VS, DEPTH_FS, 'depth');
    const mainU = uniformLocations(gl, mainProg, [
      'uViewProj', 'uLightVP', 'uAlbedo', 'uNormalMap', 'uShadowMap', 'uUVScale', 'uBaseColor', 'uEmissive',
      'uSunDir', 'uSunColor', 'uFillColor', 'uSkyColor', 'uGroundColor', 'uFogColor', 'uFogSunColor', 'uCamPos',
      'uRoughness', 'uMetalness', 'uNormalStrength', 'uFogDensity', 'uExposure', 'uShadowTexel', 'uShadowBias', 'uTime', 'uNearCut',
    ]);
    const skyU = uniformLocations(gl, skyProg, [
      'uCamPos', 'uRight', 'uUp', 'uForward', 'uSunDir', 'uSunColor', 'uFogColor', 'uFogSunColor',
      'uZenith', 'uMidSky', 'uCloudLit', 'uCloudShadow', 'uTanHalfFov', 'uAspect', 'uTime', 'uExposure',
    ]);
    const depthU = uniformLocations(gl, depthProg, ['uLightVP']);
    const emptyVao = gl.createVertexArray();

    // 阴影贴图
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    let shadowSize = params.get('shadow') ? parseInt(params.get('shadow'), 10) : 4096;
    if (!Number.isFinite(shadowSize)) shadowSize = 4096;
    shadowSize = Math.max(1024, Math.min(shadowSize, Math.min(maxTex, 4096)));
    const shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, shadowSize, shadowSize, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const fbStatus = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (fbStatus !== gl.FRAMEBUFFER_COMPLETE) throw new Error('阴影帧缓冲创建失败：0x' + fbStatus.toString(16));

    // 光源矩阵
    const sunTarget = [0, 4, 20];
    const lightDist = 140, half = 76;
    const lightEye = MP.v3.add(sunTarget, MP.v3.mul(LOOK.sunDir, lightDist));
    const lightView = MP.mat4.lookAt(lightEye, sunTarget, [0, 1, 0]);
    const lightProj = MP.mat4.ortho(-half, half, -half, half, 20, 280);
    const lightVP = MP.mat4.multiply(lightProj, lightView);

    // 预渲染阴影
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
    gl.viewport(0, 0, shadowSize, shadowSize);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.CULL_FACE);
    gl.colorMask(false, false, false, false);
    gl.clearDepth(1.0);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(depthProg);
    gl.uniformMatrix4fv(depthU.uLightVP, false, lightVP);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 3.0);
    for (const it of items) {
      gl.bindVertexArray(it.vao);
      gl.drawElements(gl.TRIANGLES, it.count, gl.UNSIGNED_INT, 0);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.colorMask(true, true, true, true);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // 相机
    const initAspect = Math.max(0.2, (canvas.clientWidth || global.innerWidth || 1600) / (canvas.clientHeight || global.innerHeight || 950));
    let defaults = computeViewPreset(initAspect);
    LOOK.fovY = defaults.fovY;
    const cam = {
      az: AZ_INIT, el: defaults.el, dist: defaults.dist, target: defaults.target.slice(),
      goalAz: AZ_INIT, goalEl: defaults.el, goalDist: defaults.dist, goalTarget: defaults.target.slice(),
    };
    applyQueryCamera(cam, params);
    const fixedTime = params.has('t') ? parseFloat(params.get('t')) : null;

    // 画布与状态
    let cssW = 1, cssH = 1, bufW = 1, bufH = 1;
    const dprOverride = params.has('dpr') ? Math.max(0.5, Math.min(parseFloat(params.get('dpr')) || 1, 3)) : null;
    let resizedOnce = false;
    let qualityScale = 1; // 低帧率时自动降低内部渲染分辨率，保证拖动顺滑
    function resize() {
      const rect = canvas.getBoundingClientRect();
      const newW = Math.max(1, Math.round(rect.width || global.innerWidth));
      const newH = Math.max(1, Math.round(rect.height || global.innerHeight));
      const aspect = newW / newH;
      const nextDefaults = computeViewPreset(aspect);
      const wasPortrait = cssW > 1 ? cssW / cssH < 1 : aspect < 1;
      cssW = newW; cssH = newH;
      defaults = nextDefaults;
      LOOK.fovY = defaults.fovY;
      let dpr = dprOverride !== null ? dprOverride : Math.min(global.devicePixelRatio || 1, 1.75);
      if (dprOverride === null && global.matchMedia && global.matchMedia('(pointer: coarse)').matches) dpr = Math.min(dpr, 1.5);
      if (SHOT && dprOverride === null) dpr = 1;
      if (!SHOT && dprOverride === null) dpr *= qualityScale;
      bufW = Math.max(1, Math.round(cssW * dpr));
      bufH = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== bufW || canvas.height !== bufH) {
        canvas.width = bufW;
        canvas.height = bufH;
      }
      // 横屏/竖屏切换时回到适合新画幅的默认机位（用阻尼过渡）
      if (resizedOnce && wasPortrait !== (aspect < 1)) {
        cam.goalAz = AZ_INIT;
        cam.goalEl = defaults.el;
        cam.goalDist = defaults.dist;
        cam.goalTarget = defaults.target.slice();
      }
      resizedOnce = true;
    }
    resize();
    let resizePending = false;
    global.addEventListener('resize', () => { resizePending = true; });

    const stats = { calls: items.length + 1, triangles: Math.round(triangles), vertices: Math.round(vertices), parts: items.length };

    // 渲染
    const tmpRight = [0, 0, 0], tmpUp = [0, 0, 0], tmpFwd = [0, 0, 0];
    function computeView() {
      const ce = Math.cos(cam.el), se = Math.sin(cam.el), ca = Math.cos(cam.az), sa = Math.sin(cam.az);
      const eye = [
        cam.target[0] + cam.dist * ce * sa,
        cam.target[1] + cam.dist * se,
        cam.target[2] + cam.dist * ce * ca,
      ];
      const fwd = MP.v3.norm(MP.v3.sub(cam.target, eye));
      let right = MP.v3.cross(fwd, [0, 1, 0]);
      if (MP.v3.len(right) < 1e-5) right = [1, 0, 0];
      right = MP.v3.norm(right);
      const up = MP.v3.cross(right, fwd);
      const view = MP.mat4.lookAt(eye, cam.target, [0, 1, 0]);
      const proj = MP.mat4.perspective(LOOK.fovY, cssW / cssH, 0.6, 1500);
      const vp = MP.mat4.multiply(proj, view);
      tmpRight[0] = right[0]; tmpRight[1] = right[1]; tmpRight[2] = right[2];
      tmpUp[0] = up[0]; tmpUp[1] = up[1]; tmpUp[2] = up[2];
      tmpFwd[0] = fwd[0]; tmpFwd[1] = fwd[1]; tmpFwd[2] = fwd[2];
      return { eye, vp };
    }

    function draw(time) {
      if (resizePending) { resizePending = false; resize(); }
      if (canvas.width !== bufW || canvas.height !== bufH) { canvas.width = bufW; canvas.height = bufH; }
      const { eye, vp } = computeView();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, bufW, bufH);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.clearColor(0.7, 0.55, 0.4, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      // 天空
      gl.disable(gl.DEPTH_TEST);
      gl.depthMask(false);
      gl.useProgram(skyProg);
      gl.uniform3fv(skyU.uCamPos, eye);
      gl.uniform3fv(skyU.uRight, tmpRight);
      gl.uniform3fv(skyU.uUp, tmpUp);
      gl.uniform3fv(skyU.uForward, tmpFwd);
      gl.uniform3fv(skyU.uSunDir, LOOK.sunDir);
      gl.uniform3fv(skyU.uSunColor, LOOK.sunSkyColor);
      gl.uniform3fv(skyU.uFogColor, LOOK.fogColor);
      gl.uniform3fv(skyU.uFogSunColor, LOOK.fogSunColor);
      gl.uniform3fv(skyU.uZenith, LOOK.zenith);
      gl.uniform3fv(skyU.uMidSky, LOOK.midSky);
      gl.uniform3fv(skyU.uCloudLit, LOOK.cloudLit);
      gl.uniform3fv(skyU.uCloudShadow, LOOK.cloudShadow);
      gl.uniform1f(skyU.uTanHalfFov, Math.tan(LOOK.fovY / 2));
      gl.uniform1f(skyU.uAspect, cssW / cssH);
      gl.uniform1f(skyU.uTime, time);
      gl.uniform1f(skyU.uExposure, LOOK.exposure);
      gl.bindVertexArray(emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // 场景
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.useProgram(mainProg);
      gl.uniformMatrix4fv(mainU.uViewProj, false, vp);
      gl.uniformMatrix4fv(mainU.uLightVP, false, lightVP);
      gl.uniform3fv(mainU.uSunDir, LOOK.sunDir);
      gl.uniform3fv(mainU.uSunColor, LOOK.sunColor);
      gl.uniform3fv(mainU.uFillColor, LOOK.fillColor);
      gl.uniform3fv(mainU.uSkyColor, LOOK.skyColor);
      gl.uniform3fv(mainU.uGroundColor, LOOK.groundColor);
      gl.uniform3fv(mainU.uFogColor, LOOK.fogColor);
      gl.uniform3fv(mainU.uFogSunColor, LOOK.fogSunColor);
      gl.uniform3fv(mainU.uCamPos, eye);
      gl.uniform1f(mainU.uFogDensity, LOOK.fogDensity);
      gl.uniform1f(mainU.uExposure, LOOK.exposure);
      gl.uniform1f(mainU.uShadowTexel, 1.45 / shadowSize);
      gl.uniform1f(mainU.uShadowBias, 0.00028);
      gl.uniform1f(mainU.uTime, time);
      gl.uniform1i(mainU.uAlbedo, 0);
      gl.uniform1i(mainU.uNormalMap, 1);
      gl.uniform1i(mainU.uShadowMap, 2);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, shadowTex);
      let lastMat = null;
      for (const it of items) {
        const m = it.mat, d = m.def;
        if (m !== lastMat) {
          lastMat = m;
          gl.uniform3fv(mainU.uBaseColor, d.color);
          gl.uniform1f(mainU.uRoughness, d.roughness);
          gl.uniform1f(mainU.uMetalness, d.metalness || 0);
          gl.uniform1f(mainU.uNormalStrength, d.normalStrength === undefined ? 1 : d.normalStrength);
          gl.uniform2fv(mainU.uUVScale, d.uv || [1, 1]);
          gl.uniform3fv(mainU.uEmissive, d.emissive || [0, 0, 0]);
          gl.uniform1f(mainU.uNearCut, d.nearCut || 0);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, m.albedo);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, m.normal);
        }
        gl.bindVertexArray(it.vao);
        gl.drawElements(gl.TRIANGLES, it.count, gl.UNSIGNED_INT, 0);
      }
      gl.bindVertexArray(null);
    }

    function applyQueryCamera(cam, params) {
      const num = (k, d) => {
        if (!params.has(k)) return d;
        const v = parseFloat(params.get(k));
        return Number.isFinite(v) ? v : d;
      };
      let az = num('az', cam.az), el = num('el', cam.el), dist = num('r', cam.dist);
      let target = [num('tx', cam.target[0]), num('ty', cam.target[1]), num('tz', cam.target[2])];
      if (params.has('cam')) {
        const v = params.get('cam').split(',').map(Number);
        if (v.length === 6 && v.every(Number.isFinite)) {
          const d = [v[0] - v[3], v[1] - v[4], v[2] - v[5]];
          dist = Math.hypot(d[0], d[1], d[2]);
          el = Math.asin(Math.max(-1, Math.min(1, d[1] / Math.max(dist, 1e-3))));
          az = Math.atan2(d[0], d[2]);
          target = [v[3], v[4], v[5]];
        }
      }
      cam.az = cam.goalAz = az;
      cam.el = cam.goalEl = Math.max(0.025, Math.min(1.38, el));
      cam.dist = cam.goalDist = Math.max(MIN_DIST, Math.min(defaults.maxDist, dist));
      cam.target = cam.goalTarget = target.slice();
    }

    return {
      stats,
      shadowSize,
      cam,
      draw,
      resize,
      setAuto: null,
      updateCamera(dt) {
        // 平滑阻尼
        const k = 1 - Math.exp(-Math.min(dt, 0.05) * 9.5);
        cam.az += (cam.goalAz - cam.az) * k;
        cam.el += (cam.goalEl - cam.el) * k;
        cam.dist += (cam.goalDist - cam.dist) * k;
        for (let i = 0; i < 3; i++) cam.target[i] += (cam.goalTarget[i] - cam.target[i]) * k;
      },
      reset(instant) {
        cam.goalAz = AZ_INIT;
        cam.goalEl = defaults.el;
        cam.goalDist = defaults.dist;
        cam.goalTarget = defaults.target.slice();
        if (instant) {
          cam.az = AZ_INIT; cam.el = defaults.el; cam.dist = defaults.dist; cam.target = defaults.target.slice();
        }
      },
      maxDistance() { return defaults.maxDist; },
      applyQueryCamera,
      getCurrentInfo() {
        return { az: cam.az, el: cam.el, dist: cam.dist, target: cam.target.slice(), buffer: [bufW, bufH], css: [cssW, cssH] };
      },
      start() {
        let startMs = performance.now();
        let last = startMs;
        let lastRaw = startMs;
        let frames = 0;
        let time = 0;
        let perfAccum = 0, perfCount = 0;
        const loop = (now) => {
          const rawDt = Math.max(0.0001, (now - lastRaw) / 1000);
          lastRaw = now;
          const dt = Math.min(0.05, rawDt);
          last = now;
          // 仅在未锁定 dpr 的正常浏览模式下自适应画质
          if (!SHOT && dprOverride === null && !document.hidden && now - startMs > 2500) {
            perfAccum += Math.min(rawDt, 0.25);
            perfCount++;
            if (perfAccum >= 1.8) {
              const avg = perfAccum / perfCount;
              perfAccum = 0; perfCount = 0;
              if (avg > 1 / 27 && qualityScale > 0.62) {
                qualityScale = Math.max(0.62, qualityScale * 0.84);
                resize();
                global.__QUALITY = qualityScale;
              }
            }
          }
          if (renderer.autoRotate) {
            cam.goalAz += dt * 0.05;
          }
          renderer.updateCamera(dt);
          time = fixedTime !== null && Number.isFinite(fixedTime) ? fixedTime : (now - startMs) / 1000;
          renderer.draw(time);
          frames++;
          global.__FRAMES = frames;
          if (frames === 2) {
            document.body.classList.add('ready');
            if (loadingEl) {
              setTimeout(() => loadingEl.classList.add('gone'), SHOT ? 0 : 900);
            }
          }
          if (frames === 3) {
            global.__READY = true;
          }
          global.requestAnimationFrame(loop);
        };
        renderer.autoRotate = false;
        global.requestAnimationFrame(loop);
      },
    };
  }

  /* ============================================================
     交互与界面
     ============================================================ */
  function setupControls(renderer) {
    const cam = renderer.cam;
    const autoBtn = document.getElementById('autoBtn');
    const resetBtn = document.getElementById('resetBtn');
    const compassDial = document.getElementById('compassDial');
    const pointers = new Map();
    let mode = null;
    let pinch = null;

    function setAuto(v) {
      renderer.autoRotate = !!v;
      if (!autoBtn) return;
      autoBtn.classList.toggle('active', renderer.autoRotate);
      autoBtn.setAttribute('aria-pressed', renderer.autoRotate ? 'true' : 'false');
      const label = autoBtn.querySelector('.btn-label');
      if (label) label.textContent = renderer.autoRotate ? '暂停巡游' : '自动巡游';
    }
    renderer.setAuto = setAuto;

    function clampDistance(v) { return Math.max(MIN_DIST, Math.min(renderer.maxDistance(), v)); }
    function rotateBy(dx, dy) {
      cam.goalAz -= dx * 0.0052;
      cam.goalEl = Math.max(0.03, Math.min(1.38, cam.goalEl + dy * 0.0036));
    }
    function panBy(dx, dy) {
      // 让画面上同样的像素位移对应近似相同的世界位移
      const w = canvas.clientWidth || global.innerWidth || 1;
      const h = canvas.clientHeight || global.innerHeight || 1;
      const halfH = Math.tan(LOOK.fovY / 2) * cam.goalDist;
      const halfW = halfH * (w / h);
      const mx = (dx / w) * halfW * 2;
      const my = (dy / h) * halfH * 2 * 0.85;
      const ca = Math.cos(cam.az), sa = Math.sin(cam.az);
      // 屏幕右方向为 (cos az, 0, -sin az)
      cam.goalTarget[0] -= ca * mx;
      cam.goalTarget[2] += sa * mx;
      cam.goalTarget[1] += my;
      cam.goalTarget[0] = Math.max(-32, Math.min(32, cam.goalTarget[0]));
      cam.goalTarget[1] = Math.max(0.5, Math.min(24, cam.goalTarget[1]));
      cam.goalTarget[2] = Math.max(-34, Math.min(35, cam.goalTarget[2]));
    }

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      setAuto(false);
      if (pointers.size === 1) {
        mode = (e.button === 2 || e.button === 1 || e.shiftKey || e.ctrlKey) ? 'pan' : 'rotate';
        pinch = null;
      } else if (pointers.size === 2) {
        mode = 'pinch';
        pinch = null;
      }
      canvas.classList.add('dragging');
    });

    function beginPinch() {
      const pts = Array.from(pointers.values());
      const dx = pts[0].x - pts[1].x, dy = pts[0].y - pts[1].y;
      pinch = { dist: Math.hypot(dx, dy) || 1, mx: (pts[0].x + pts[1].x) / 2, my: (pts[0].y + pts[1].y) / 2 };
    }
    canvas.addEventListener('pointermove', (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const px = p.x, py = p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pointers.size === 1) {
        const dx = p.x - px, dy = p.y - py;
        if (mode === 'pan') panBy(dx, dy);
        else rotateBy(dx, dy);
      } else if (pointers.size === 2) {
        if (!pinch) { beginPinch(); return; }
        const pts = Array.from(pointers.values());
        const dx = pts[0].x - pts[1].x, dy = pts[0].y - pts[1].y;
        const dist = Math.hypot(dx, dy) || 1;
        const mx = (pts[0].x + pts[1].x) / 2, my = (pts[0].y + pts[1].y) / 2;
        if (pinch.dist > 1) {
          cam.goalDist = clampDistance(cam.goalDist * (pinch.dist / dist));
        }
        panBy(mx - pinch.mx, my - pinch.my);
        pinch = { dist, mx, my };
      }
    });
    function releasePointer(e) {
      pointers.delete(e.pointerId);
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (pointers.size === 0) {
        mode = null; pinch = null;
        canvas.classList.remove('dragging');
      } else if (pointers.size === 1) {
        mode = 'rotate'; pinch = null;
      } else {
        mode = 'pinch'; pinch = null;
      }
    }
    canvas.addEventListener('pointerup', releasePointer);
    canvas.addEventListener('pointercancel', releasePointer);
    canvas.addEventListener('lostpointercapture', (e) => { if (pointers.has(e.pointerId)) releasePointer(e); });

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      let delta = e.deltaY;
      if (e.deltaMode === 1) delta *= 16;
      else if (e.deltaMode === 2) delta *= 100;
      delta = Math.max(-240, Math.min(240, delta));
      cam.goalDist = clampDistance(cam.goalDist * Math.exp(delta * 0.00115));
    }, { passive: false });

    canvas.addEventListener('dblclick', () => {
      setAuto(false);
      renderer.reset(false);
    });

    if (autoBtn) {
      autoBtn.addEventListener('click', () => {
        setAuto(!renderer.autoRotate);
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        setAuto(false);
        renderer.reset(false);
      });
    }

    global.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'BUTTON' && (e.code === 'Space' || e.code === 'Enter')) return;
      let handled = true;
      if (e.code === 'ArrowLeft') cam.goalAz -= 0.14;
      else if (e.code === 'ArrowRight') cam.goalAz += 0.14;
      else if (e.code === 'ArrowUp') cam.goalEl = Math.min(1.38, cam.goalEl + 0.08);
      else if (e.code === 'ArrowDown') cam.goalEl = Math.max(0.03, cam.goalEl - 0.08);
      else if (e.code === 'Equal' || e.code === 'NumpadAdd') cam.goalDist = clampDistance(cam.goalDist * 0.9);
      else if (e.code === 'Minus' || e.code === 'NumpadSubtract') cam.goalDist = clampDistance(cam.goalDist * 1.1);
      else if (e.code === 'KeyR') { setAuto(false); renderer.reset(false); }
      else if (e.code === 'Space') { setAuto(!renderer.autoRotate); }
      else handled = false;
      if (handled) e.preventDefault();
    });

    global.__VIEW = {
      getCamera() {
        return { az: cam.az, el: cam.el, dist: cam.dist, target: cam.target.slice(), goal: { az: cam.goalAz, el: cam.goalEl, dist: cam.goalDist, target: cam.goalTarget.slice() } };
      },
      set(o) {
        if (!o) return;
        if (Number.isFinite(o.az)) cam.az = cam.goalAz = o.az;
        if (Number.isFinite(o.el)) cam.el = cam.goalEl = Math.max(0.03, Math.min(1.38, o.el));
        if (Number.isFinite(o.dist)) cam.dist = cam.goalDist = Math.max(MIN_DIST, Math.min(renderer.maxDistance(), o.dist));
        if (Array.isArray(o.target)) cam.target = cam.goalTarget = o.target.slice();
      },
      reset(instant) { setAuto(false); renderer.reset(instant !== false); },
      auto: setAuto,
    };

    // 指南针：表盘随相机方位角旋转，上方代表视线前方
    function updateCompass() {
      if (!compassDial) return;
      const deg = (cam.az * 180) / Math.PI;
      compassDial.style.transform = 'rotate(' + deg.toFixed(2) + 'deg)';
    }
    updateCompass();
    // 每帧更新指南针与一些界面状态的小循环（与渲染循环并行，开销极小）
    (function compassLoop() {
      updateCompass();
      global.requestAnimationFrame(compassLoop);
    })();
  }

  /* ============================================================
     启动
     ============================================================ */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', schedule);
  } else {
    schedule();
  }
  function schedule() {
    if (SHOT) document.body.classList.add('shot');
    // 先让加载界面绘制一帧，再进行纹理和几何构建
    global.requestAnimationFrame(() => setTimeout(boot, SHOT ? 0 : 40));
  }
})(window);
