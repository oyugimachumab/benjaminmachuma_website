// ================================================================
//  FX: the lighting renderer for the courses (WebGL2)
//
//  The game still draws the course with a normal 2D canvas. Each frame
//  it hands this renderer four pictures of the same view:
//    scene  - the colours (what you'd see with no lighting)
//    matA   - R: height of things that cast shadows (bushes, hedges)
//             G: roughness (0 = shiny like water, 1 = dull like sand)
//             B: subsurface amount (how much light glows through, for leaves)
//    matB   - R: glow (pads, coins)   G: metal (coins)
//             B: height of things that don't cast shadows (ball, coins)
//    over   - aim line, particles and text, laid on top unlit
//
//  Passes: lighting → light shafts → bloom → ACES tone mapping → screen.
//  If WebGL2 isn't available, FX.init returns false and the game draws
//  the plain 2D version instead.
// ================================================================

const FX = (() => {
  // Where the sun is: up and to the top-left (x right, y down, z up)
  const SUN = (() => {
    const v = [-0.45, -0.55, 0.72];
    const l = Math.hypot(...v);
    return v.map((c) => c / l);
  })();

  const settings = {
    exposure: 1.0,
    bloom: 0.16,       // how strong the glow is
    bloomThreshold: 1.1,
    shafts: 0.09,      // how strong the light shafts are
    saturation: 1.1    // a little extra colour before tone mapping
  };

  let gl = null;
  let canvas = null;
  let vao = null;
  const prog = {};
  const tex = {};
  let rt = null; // render targets, rebuilt when the size changes
  let lost = false;

  // ---------- Shaders ----------
  const VERT = `#version 300 es
  void main() {
    vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
  }`;

  const COMMON = `#version 300 es
  precision highp float;
  out vec4 o;
  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);   // smooth (quintic) blend: no grid lines
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
    return s;
  }
  `;

  // Pass 1: light the course
  const LIGHT = COMMON + `
  uniform sampler2D uScene, uMatA, uMatB;
  uniform vec2 uRes;
  uniform vec3 uSun;
  uniform float uTime;
  const float H = 60.0;          // height 1.0 = 60 course pixels
  const float PX = 1.0 / 800.0;  // one course pixel in texture units

  vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }
  float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
  float heightAt(vec2 uv) { return texture(uMatA, uv).r + texture(uMatB, uv).b; }

  void main() {
    vec2 uv = gl_FragCoord.xy / uRes;
    uv.y = 1.0 - uv.y;
    vec2 p = uv * 800.0;                       // course pixels, y down
    vec4 A = texture(uMatA, uv);
    vec4 B = texture(uMatB, uv);
    vec3 albedo = toLinear(texture(uScene, uv).rgb);
    float rough = A.g, sss = A.b, glow = B.r, metal = B.g;
    float h0 = (A.r + B.b) * H;
    float water = smoothstep(0.14, 0.08, rough);
    float sand = smoothstep(0.9, 0.95, rough);
    float raised = smoothstep(0.6, 3.0, h0);
    float grass = (1.0 - raised) * (1.0 - water) * (1.0 - sand);
    float jitter = hash(gl_FragCoord.xy);

    // ---- Normal mapping: shape from the height map ----
    vec2 dx = vec2(PX, 0.0), dy = vec2(0.0, PX);
    float hl = heightAt(uv - dx), hr = heightAt(uv + dx);
    float hu = heightAt(uv - dy), hd = heightAt(uv + dy);
    vec3 n = vec3((hl - hr) * H * 0.5, (hu - hd) * H * 0.5, 1.0);

    // ...plus fine detail taken from the painted art (leaves, grass, stone)
    float e = 0.8 * PX;
    float ll = luma(texture(uScene, uv - vec2(e, 0)).rgb), lr = luma(texture(uScene, uv + vec2(e, 0)).rgb);
    float lu = luma(texture(uScene, uv - vec2(0, e)).rgb), ld = luma(texture(uScene, uv + vec2(0, e)).rgb);
    float bump = mix(1.4, 2.6, sss) * (1.0 - water) * (1.0 - 0.6 * sand);
    n.xy += vec2(ll - lr, lu - ld) * bump;

    // ---- Procedural noise ----
    // grass: tiny blade bumps, and big soft patches of lighter/darker grass
    if (grass > 0.01) {
      vec2 q = p * 0.9;
      n.xy += vec2(noise(q) - noise(q + vec2(5.2, 1.3)), noise(q + vec2(2.7, 8.1)) - noise(q + vec2(9.4, 3.6))) * 0.3 * grass;
      float patchy = fbm(p / 170.0);
      albedo *= mix(vec3(1.0), mix(vec3(0.86, 0.93, 0.82), vec3(1.1, 1.06, 0.86), patchy), grass);
    }
    // sand: wind ripples
    if (sand > 0.01) {
      float warp = fbm(p * 0.04) * 6.0;
      float r = cos(p.x * 0.5 + p.y * 0.22 + warp);
      n.xy += vec2(0.5, 0.22) * r * 0.5 * sand;
      albedo *= 1.0 + (noise(p * 1.7) - 0.5) * 0.12 * sand;
    }
    // water: two layers of moving waves
    if (water > 0.01) {
      vec2 w1 = p * 0.05 + vec2(uTime * 0.22, uTime * 0.15);
      vec2 w2 = p * 0.09 - vec2(uTime * 0.18, -uTime * 0.27);
      float a0 = fbm(w1), ax = fbm(w1 + vec2(0.06, 0.0)), ay = fbm(w1 + vec2(0.0, 0.06));
      float b0 = noise(w2), bx = noise(w2 + vec2(0.06, 0.0)), by = noise(w2 + vec2(0.0, 0.06));
      n.xy += (vec2(a0 - ax, a0 - ay) * 9.0 + vec2(b0 - bx, b0 - by) * 4.0) * water;
    }
    n = normalize(n);

    // ---- Soft directional shadows: march toward the sun through the height map ----
    vec2 sunDir = normalize(uSun.xy);
    float slope = uSun.z / length(uSun.xy);
    float shadow = 1.0;
    for (int i = 1; i <= 22; i++) {
      float d = (float(i) + jitter) * 3.0;
      float hs = texture(uMatA, uv + sunDir * d * PX).r * H;
      float ray = h0 + 1.5 + slope * d;
      shadow = min(shadow, clamp(0.5 + (ray - hs) / (d * 0.3 + 2.0), 0.0, 1.0));
    }
    shadow = shadow * shadow * (3.0 - 2.0 * shadow);

    // drifting cloud shadows (procedural noise)
    float cloud = smoothstep(0.42, 0.78, fbm(p / 320.0 + vec2(uTime * 0.012, uTime * 0.007)));
    float sunVis = shadow * mix(1.0, 0.7, cloud);

    // ---- Ambient occlusion: darker where taller things are close ----
    float occ = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.785 + jitter;
      vec2 dir = vec2(cos(a), sin(a));
      occ += max(0.0, texture(uMatA, uv + dir * 6.0 * PX).r * H - h0) / 6.0;
      occ += max(0.0, texture(uMatA, uv + dir * 15.0 * PX).r * H - h0) / 15.0;
    }
    float ao = clamp(1.0 - occ * 0.07, 0.4, 1.0);

    // ---- Lighting ----
    vec3 sunCol = vec3(1.0, 0.94, 0.82) * 1.05;
    vec3 skyCol = vec3(0.62, 0.76, 1.0) * 0.5;
    vec3 groundCol = vec3(0.35, 0.5, 0.18) * 0.3;
    vec3 V = vec3(0.0, 0.0, 1.0);
    float ndl = dot(n, uSun);
    float wrap = 0.5 * sss;                                   // leaves let light wrap around
    float diffuse = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
    vec3 ambient = mix(groundCol, skyCol, n.z * 0.5 + 0.5) * ao;

    // Roughness mapping drives a GGX specular highlight
    vec3 F0 = mix(vec3(0.04), albedo, metal);
    vec3 Hv = normalize(uSun + V);
    float a2 = max(rough * rough, 0.003); a2 *= a2;
    float ndh = max(dot(n, Hv), 0.0), ndv = max(n.z, 0.05), ndlc = max(ndl, 0.0);
    float D = a2 / (3.14159 * pow(ndh * ndh * (a2 - 1.0) + 1.0, 2.0));
    float k = (rough + 1.0) * (rough + 1.0) / 8.0;
    float G = (ndv / (ndv * (1.0 - k) + k)) * (ndlc / (ndlc * (1.0 - k) + k));
    vec3 F = F0 + (1.0 - F0) * pow(1.0 - max(dot(Hv, V), 0.0), 5.0);
    vec3 spec = min(D * G * F / (4.0 * ndv * ndlc + 0.001), vec3(25.0)) * ndlc;
    vec3 kd = (1.0 - F) * (1.0 - metal);

    vec3 col = kd * albedo * (sunCol * diffuse * sunVis + ambient)
             + spec * sunCol * sunVis * (1.0 - 0.6 * cloud);

    // water: reflect a bit of sky, more at grazing angles
    col += water * skyCol * (0.06 + 2.0 * pow(1.0 - n.z, 2.0));

    // ---- Subsurface scattering: sun glowing through the edges of leaves ----
    if (sss > 0.01) {
      float thin = clamp(1.0 - n.z, 0.0, 1.0);
      float back = clamp(dot(normalize(n.xy + 1e-5), -sunDir) * 0.7 + 0.3, 0.0, 1.0);
      col += albedo * vec3(0.9, 1.15, 0.35) * sunCol * sss * (thin * back * 1.7 + 0.08) * mix(0.45, 1.0, sunVis);
    }

    // ---- Fresnel rim light on raised, rounded things ----
    float fres = pow(clamp(1.0 - n.z, 0.0, 1.0), 3.0) * raised;
    col += fres * mix(skyCol * 1.3, vec3(0.8, 1.0, 0.45) * 0.55, sss) * (0.45 + 0.55 * sunVis) * (1.0 - 0.5 * rough);

    // glowing things (pads, coin glints) are brighter than white so they bloom
    col += albedo * glow * 3.5;

    o = vec4(col, 1.0);
  }`;

  // Pass 2: light shafts (how open the air is toward the sun)
  const SHAFTS = COMMON + `
  uniform sampler2D uMatA;
  uniform vec2 uRes;
  uniform vec3 uSun;
  void main() {
    vec2 uv = gl_FragCoord.xy / uRes;
    uv.y = 1.0 - uv.y;
    vec2 sunDir = normalize(uSun.xy);
    float j = hash(gl_FragCoord.xy);
    float acc = 0.0, w = 1.0, total = 0.0;
    for (int i = 0; i < 24; i++) {
      vec2 q = uv + sunDir * (float(i) + j) * 7.0 / 800.0;
      float blocked = smoothstep(0.08, 0.35, texture(uMatA, q).r);
      acc += (1.0 - blocked) * w;
      total += w;
      w *= 0.93;
    }
    o = vec4(vec3(acc / total), 1.0);
  }`;

  // Bloom: keep only the bright parts...
  const PREFILTER = COMMON + `
  uniform sampler2D uSrc;
  uniform vec2 uRes;
  uniform float uThreshold;
  void main() {
    vec3 c = min(texture(uSrc, gl_FragCoord.xy / uRes).rgb, vec3(30.0));
    float l = max(c.r, max(c.g, c.b));
    float knee = 0.5;
    float soft = clamp(l - uThreshold + knee, 0.0, 2.0 * knee);
    soft = soft * soft / (4.0 * knee + 1e-4);
    o = vec4(c * max(soft, l - uThreshold) / max(l, 1e-4), 1.0);
  }`;

  // ...shrink it a few times (each step blurs)...
  const DOWN = COMMON + `
  uniform sampler2D uSrc;
  uniform vec2 uRes, uTexel;
  void main() {
    vec2 uv = gl_FragCoord.xy / uRes;
    vec2 h = uTexel;
    vec3 s = texture(uSrc, uv).rgb * 4.0;
    s += texture(uSrc, uv + vec2(-h.x, -h.y)).rgb + texture(uSrc, uv + vec2(h.x, -h.y)).rgb;
    s += texture(uSrc, uv + vec2(-h.x, h.y)).rgb + texture(uSrc, uv + vec2(h.x, h.y)).rgb;
    o = vec4(s / 8.0, 1.0);
  }`;

  // ...then grow it back, adding each size together for a soft, wide glow
  const UP = COMMON + `
  uniform sampler2D uLow, uCur;
  uniform vec2 uRes, uTexel;
  void main() {
    vec2 uv = gl_FragCoord.xy / uRes;
    vec2 h = uTexel;
    vec3 s = texture(uLow, uv).rgb * 4.0;
    s += (texture(uLow, uv + vec2(-h.x, 0)).rgb + texture(uLow, uv + vec2(h.x, 0)).rgb
        + texture(uLow, uv + vec2(0, -h.y)).rgb + texture(uLow, uv + vec2(0, h.y)).rgb) * 2.0;
    s += texture(uLow, uv + vec2(-h.x, -h.y)).rgb + texture(uLow, uv + vec2(h.x, -h.y)).rgb
       + texture(uLow, uv + vec2(-h.x, h.y)).rgb + texture(uLow, uv + vec2(h.x, h.y)).rgb;
    o = vec4(texture(uCur, uv).rgb + s / 16.0, 1.0);
  }`;

  // Final: add bloom + shafts, ACES filmic tone mapping, then the UI on top
  const COMPOSITE = COMMON + `
  uniform sampler2D uHdr, uBloom, uShafts, uOver;
  uniform vec2 uRes;
  uniform float uExposure, uBloomStrength, uShaftStrength, uSaturation, uTime;

  // ACES fitted (Stephen Hill)
  vec3 aces(vec3 c) {
    c = c * mat3(0.59719, 0.35458, 0.04823,
                 0.07600, 0.90834, 0.01566,
                 0.02840, 0.13383, 0.83777);
    vec3 a = c * (c + 0.0245786) - 0.000090537;
    vec3 b = c * (0.983729 * c + 0.4329510) + 0.238081;
    c = a / b;
    c = c * mat3( 1.60475, -0.53108, -0.07367,
                 -0.10208,  1.10813, -0.00605,
                 -0.00327, -0.07276,  1.07602);
    return clamp(c, 0.0, 1.0);
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / uRes;
    vec3 c = texture(uHdr, uv).rgb;
    c += texture(uBloom, uv).rgb * uBloomStrength;

    // volumetric light: open lanes toward the sun get a warm haze, with drifting dust
    vec2 p = vec2(uv.x, 1.0 - uv.y) * 800.0;
    float dust = 0.75 + 0.5 * noise(p / 90.0 + vec2(uTime * 0.05, -uTime * 0.03));
    float shaft = texture(uShafts, uv).r;
    c += vec3(1.0, 0.88, 0.65) * (shaft - 0.35) * uShaftStrength * dust;

    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = max(mix(vec3(l), c, uSaturation), 0.0);
    c = aces(c * uExposure * 1.3);
    c = pow(c, vec3(1.0 / 2.2));

    // soft vignette
    vec2 d = uv - 0.5;
    c *= 1.0 - dot(d, d) * 0.35;

    vec4 ov = texture(uOver, vec2(uv.x, 1.0 - uv.y));
    o = vec4(mix(c, ov.rgb, ov.a), 1.0);
  }`;

  // ---------- WebGL helpers ----------
  function compile(fragSrc) {
    const make = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, fragSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const loc = {};
    return {
      p,
      u(name) {
        if (!(name in loc)) loc[name] = gl.getUniformLocation(p, name);
        return loc[name];
      }
    };
  }

  function makeTexture(w, h, hdr) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    return { t, w, h };
  }

  function makeTarget(w, h) {
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    const tx = makeTexture(w, h, true);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tx.t, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("HDR target not supported");
    return { ...tx, fb };
  }

  function freeTargets() {
    if (!rt) return;
    for (const t of [rt.hdr, rt.shafts, ...rt.down, ...rt.up]) {
      gl.deleteTexture(t.t);
      gl.deleteFramebuffer(t.fb);
    }
    rt = null;
  }

  function ensureTargets(w, h) {
    if (rt && rt.w === w && rt.h === h) return;
    freeTargets();
    const down = [];
    for (let i = 1; i <= 4; i++) down.push(makeTarget(w / 2 ** i, h / 2 ** i));
    const up = [];
    for (let i = 1; i <= 3; i++) up.push(makeTarget(w / 2 ** i, h / 2 ** i));
    rt = { w, h, hdr: makeTarget(w, h), shafts: makeTarget(w / 4, h / 4), down, up };
  }

  function upload(name, source) {
    let t = tex[name];
    gl.bindTexture(gl.TEXTURE_2D, t.t);
    if (t.w !== source.width || t.h !== source.height) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      t.w = source.width;
      t.h = source.height;
    } else {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
    }
  }

  function bindTex(unit, t, program, name) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.uniform1i(program.u(name), unit);
  }

  function pass(program, target, setup) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null);
    const w = target ? target.w : canvas.width;
    const h = target ? target.h : canvas.height;
    gl.viewport(0, 0, w, h);
    gl.useProgram(program.p);
    gl.uniform2f(program.u("uRes"), w, h);
    setup(program);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function setup() {
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    prog.light = compile(LIGHT);
    prog.shafts = compile(SHAFTS);
    prog.prefilter = compile(PREFILTER);
    prog.down = compile(DOWN);
    prog.up = compile(UP);
    prog.composite = compile(COMPOSITE);
    for (const name of ["scene", "matA", "matB", "over"]) tex[name] = { ...makeTexture(1, 1, false), w: 0, h: 0 };
    // make sure half-float targets really work here
    ensureTargets(64, 64);
    rt = (freeTargets(), null);
  }

  // ---------- Public ----------
  function init(target) {
    // Try on a throwaway canvas first, so a failure leaves the real one free for 2D
    const probe = document.createElement("canvas").getContext("webgl2");
    if (!probe || !probe.getExtension("EXT_color_buffer_float")) return false;
    probe.getExtension("WEBGL_lose_context")?.loseContext();

    canvas = target;
    gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false });
    if (!gl) return false;
    gl.getExtension("EXT_color_buffer_float");
    try {
      setup();
    } catch (err) {
      console.warn("Lighting turned off:", err);
      gl = null;
      return false;
    }
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; rt = null; });
    canvas.addEventListener("webglcontextrestored", () => {
      gl.getExtension("EXT_color_buffer_float");
      setup();
      lost = false;
    });
    return true;
  }

  function render(layers, time) {
    if (!gl || lost) return;
    const w = layers.scene.width;
    const h = layers.scene.height;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ensureTargets(w, h);
    upload("scene", layers.scene);
    upload("matA", layers.matA);
    upload("matB", layers.matB);
    upload("over", layers.over);

    pass(prog.light, rt.hdr, (p) => {
      bindTex(0, tex.scene.t, p, "uScene");
      bindTex(1, tex.matA.t, p, "uMatA");
      bindTex(2, tex.matB.t, p, "uMatB");
      gl.uniform3f(p.u("uSun"), SUN[0], SUN[1], SUN[2]);
      gl.uniform1f(p.u("uTime"), time);
    });

    pass(prog.shafts, rt.shafts, (p) => {
      bindTex(0, tex.matA.t, p, "uMatA");
      gl.uniform3f(p.u("uSun"), SUN[0], SUN[1], SUN[2]);
    });

    pass(prog.prefilter, rt.down[0], (p) => {
      bindTex(0, rt.hdr.t, p, "uSrc");
      gl.uniform1f(p.u("uThreshold"), settings.bloomThreshold);
    });
    for (let i = 1; i < rt.down.length; i++) {
      const src = rt.down[i - 1];
      pass(prog.down, rt.down[i], (p) => {
        bindTex(0, src.t, p, "uSrc");
        gl.uniform2f(p.u("uTexel"), 1 / src.w, 1 / src.h);
      });
    }
    for (let i = rt.up.length - 1; i >= 0; i--) {
      const low = i === rt.up.length - 1 ? rt.down[i + 1] : rt.up[i + 1];
      pass(prog.up, rt.up[i], (p) => {
        bindTex(0, low.t, p, "uLow");
        bindTex(1, rt.down[i].t, p, "uCur");
        gl.uniform2f(p.u("uTexel"), 1 / low.w, 1 / low.h);
      });
    }

    pass(prog.composite, null, (p) => {
      bindTex(0, rt.hdr.t, p, "uHdr");
      bindTex(1, rt.up[0].t, p, "uBloom");
      bindTex(2, rt.shafts.t, p, "uShafts");
      bindTex(3, tex.over.t, p, "uOver");
      gl.uniform1f(p.u("uExposure"), settings.exposure);
      gl.uniform1f(p.u("uBloomStrength"), settings.bloom);
      gl.uniform1f(p.u("uShaftStrength"), settings.shafts);
      gl.uniform1f(p.u("uSaturation"), settings.saturation);
      gl.uniform1f(p.u("uTime"), time);
    });
  }

  return { init, render, settings };
})();
