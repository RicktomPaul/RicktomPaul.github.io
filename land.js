// A night landscape that solves a route. Each point of light walks the cheapest way to one light that
// the visitor moves. Steep ground costs more and used ground costs less, so scattered points become paths.
{
const land = document.querySelector('.land'), canvas = land.querySelector('canvas'), gl = canvas.getContext('webgl2', { alpha: false, antialias: true });
const beacon = land.querySelector('.beacon'), tools = land.querySelector('.tools'), hold = land.querySelector('.hold');
const calm = matchMedia('(prefers-reduced-motion:reduce)'), phone = matchMedia('(max-width:700px)').matches;
const weak = navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 4 || navigator.connection?.saveData;

// ---- The ground: 240 by 140 cells, seen from above. ----
const W = 240, H = 140, CELL = .1, LEFT = -12, BACK = -10, COUNT = phone ? 4200 : 9000;
const height = new Float32Array(W * H), from = new Float32Array(W * H), goal = new Float32Array(W * H);
const cost = new Float32Array(W * H), reach = new Float32Array(W * H), flow = new Float32Array(W * H * 2);
const TW = W * 2, TH = H * 2, worn = new Float32Array(TW * TH);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

function shape(seed, out) {
  // The noise reuses the same corners many times, so each corner is worked out once.
  const kept = new Float64Array(512 * 256).fill(-1);
  const hash = (x, y) => { const k = y * 512 + x; if (kept[k] >= 0) return kept[k]; const v = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453; return kept[k] = v - Math.floor(v); };
  const noise = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10);
    return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
  };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = i * CELL * .42, y = j * CELL * .42, bend = noise(x * .8 + 9, y * .8) * 1.3;
    let sum = 0, size = 1, scale = 1;
    for (let o = 0; o < 5; o++) { const n = 1 - Math.abs(noise((x + bend) * scale + o * 17, (y + bend) * scale) * 2 - 1); sum += n * n * size; size *= .46; scale *= 2.05; }
    const far = 1 - j / H;
    out[j * W + i] = Math.pow(Math.max(0, sum / 1.7 - .22), 1.7) * (.85 + far * far * 2.3);
  }
}
const at = (map, x, z) => {
  const u = clamp((x - LEFT) / CELL, 0, W - 1.01), v = clamp((z - BACK) / CELL, 0, H - 1.01), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * W + i;
  return (map[k] * (1 - a) + map[k + 1] * a) * (1 - b) + (map[k + W] * (1 - a) + map[k + W + 1] * a) * b;
};

// ---- The route: distance to the light over uneven ground (fast sweeping method). ----
const home = innerHeight > innerWidth ? 1.2 : 2.2, light = { x: home, z: -2.6, tx: home, tz: -2.6 };
let stage = 0;
// One step of ten. The frame loop takes a single step per frame, so no frame carries the whole search.
function solve() {
  if (stage === 0) {
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i, dx = height[k + (i < W - 1 ? 1 : 0)] - height[k - (i ? 1 : 0)], dz = height[k + (j < H - 1 ? W : 0)] - height[k - (j ? W : 0)];
      const used = worn[(j * 2 + 1) * TW + i * 2 + 1];
      cost[k] = CELL * (1 + height[k] * 2.6 + (dx * dx + dz * dz) * 60) / (1 + (used < 2 ? used : 2) * .55);
    }
    reach.fill(1e6);
    const li = clamp(Math.round((light.x - LEFT) / CELL), 1, W - 2), lj = clamp(Math.round((light.z - BACK) / CELL), 1, H - 2);
    reach[lj * W + li] = 0;
  } else if (stage < 9) {
    const right = (stage - 1) & 1, down = (stage - 1) & 2, di = right ? -1 : 1;
    for (let n = 0; n < H; n++) {
      const j = down ? H - 1 - n : n, up = j ? -W : 0, below = j < H - 1 ? W : 0;
      for (let m = 0, i = right ? W - 1 : 0; m < W; m++, i += di) {
        const k = j * W + i, f = cost[k], l = i ? reach[k - 1] : 1e6, r = i < W - 1 ? reach[k + 1] : 1e6, u = up ? reach[k + up] : 1e6, d = below ? reach[k + below] : 1e6;
        const a = l < r ? l : r, b = u < d ? u : d, gap = a - b;
        const t = gap >= f ? b + f : -gap >= f ? a + f : (a + b + Math.sqrt(2 * f * f - gap * gap)) / 2;
        if (t < reach[k]) reach[k] = t;
      }
    }
  } else {
    // The downhill direction in each cell, ready for every walker to read.
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i; let x = reach[i ? k - 1 : k] - reach[i < W - 1 ? k + 1 : k], z = reach[j ? k - W : k] - reach[j < H - 1 ? k + W : k];
      const size = Math.sqrt(x * x + z * z) || 1; flow[k * 2] = x / size; flow[k * 2 + 1] = z / size;
    }
  }
  stage = (stage + 1) % 10;
}
const route = () => { stage = 0; do solve(); while (stage); };

// ---- The walkers. ----
// Each walker is x, z and age in one buffer that goes to the graphics card as it is.
const dots = new Float32Array(COUNT * 3), pace = new Float32Array(COUNT); let count = COUNT;
const born = (n, first) => { dots[n * 3] = LEFT + .3 + Math.random() * (W * CELL - .6); dots[n * 3 + 1] = BACK + .3 + Math.random() * (H * CELL - .6); dots[n * 3 + 2] = first ? Math.random() * 3 : 0; pace[n] = .55 + Math.random() * .6; };
function walk(dt) {
  const fade = Math.exp(-dt * .55), add = dt * (phone ? 5.2 : 2.6) * COUNT / count, side = add * .16, shake = dt * .16;
  for (let k = 0; k < worn.length; k++) worn[k] *= fade;
  for (let n = 0; n < count; n++) {
    const o = n * 3; let x = dots[o], z = dots[o + 1];
    const u = (x - LEFT) / CELL, v = (z - BACK) / CELL, i = u | 0, j = v | 0, a = u - i, b = v - j, k = (j * W + i) * 2, l = k + W * 2;
    let gx = (flow[k] * (1 - a) + flow[k + 2] * a) * (1 - b) + (flow[l] * (1 - a) + flow[l + 2] * a) * b;
    let gz = (flow[k + 1] * (1 - a) + flow[k + 3] * a) * (1 - b) + (flow[l + 1] * (1 - a) + flow[l + 3] * a) * b;
    const go = pace[n] * dt * 1.25 / (Math.sqrt(gx * gx + gz * gz) || 1);
    x = clamp(x + gx * go + (Math.random() - .5) * shake, LEFT + .1, -LEFT - .2); z = clamp(z + gz * go + (Math.random() - .5) * shake, BACK + .1, BACK + H * CELL - .2);
    dots[o] = x; dots[o + 1] = z; dots[o + 2] += dt;
    const lx = x - light.x, lz = z - light.z;
    if (lx * lx + lz * lz < .0256 || dots[o + 2] > 26) born(n);
    else if (dots[o + 2] > .4) { const t = ((z - BACK) / CELL * 2 | 0) * TW + ((x - LEFT) / CELL * 2 | 0); worn[t] += add; worn[t + 1] += side; worn[t - 1] += side; worn[t + TW] += side; worn[t - TW] += side; }
  }
}

// ---- The picture. ----
// The arrival, in seconds: an aurora gathers, the clouds open, the prism beam lands at HIT, the shockwave throws the code, the code builds the name, the name ignites at LAND.
const HIT = .8, LAND = 2.25;
const COMMON = `#version 300 es
precision highp float; precision highp sampler2D;
uniform vec3 eye, lamp; uniform vec4 lens; uniform float aspect;
vec4 project(vec3 p) { vec3 q = p - eye; float x = cos(lens.x) * q.x + sin(lens.x) * q.z, z = cos(lens.x) * q.z - sin(lens.x) * q.x;
  float y = cos(lens.y) * q.y - sin(lens.y) * z, w = -(sin(lens.y) * q.y + cos(lens.y) * z); return vec4(x * lens.z / aspect, y * lens.z, w * 1.004 - .2, w); }
vec3 sky(float up) { up += .1; vec3 c = mix(vec3(.17, .27, .37), vec3(.085, .15, .235), smoothstep(-.02, .09, up)); c = mix(c, vec3(.022, .062, .115), smoothstep(.05, .22, up)); return mix(c, vec3(.005, .014, .032), smoothstep(.16, .5, up)); }
float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5) - .5; }
// The film grade. Shadows lean blue, bright parts keep their colour. Before the landing the world is colder and nearly without colour; the landing brings the gold in.
vec3 grade(vec3 c, float age) {
  float hush = smoothstep(0., .3, age) * (1. - smoothstep(${HIT - .08}, ${HIT}, age)), cold = smoothstep(0., .3, age) * (age < ${HIT} ? 1. : exp((${HIT} - age) * 2.4));
  c *= 1. - .45 * hush; c = c * (1. + c * .16) / (1. + c); c = pow(c, vec3(.9, .885, .87)) * 1.34;
  float l = dot(c, vec3(.25, .65, .1)); c = mix(vec3(l), c, 1.14); c += vec3(-.006, .001, .014) * (1. - smoothstep(0., .35, l));
  return mix(max(c, 0.), l * vec3(.78, .98, 1.22), cold * .6); }
// Every hue in turn, a little softened.
vec3 prism(float t) { return mix(vec3(.8), .5 + .5 * cos(6.2832 * (t + vec3(0., .67, .33))), .88); }
`;
// Every shader starts to compile at once. `ready` asks, without waiting, whether the card has finished.
const programs = [], parallel = gl?.getExtension('KHR_parallel_shader_compile');
const ready = () => !parallel || programs.every(({ made }) => gl.getProgramParameter(made, parallel.COMPLETION_STATUS_KHR));
const finish = () => { for (const { made, spot } of programs) {
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(made));
  for (const n of ['eye', 'lamp', 'lens', 'aspect', 'box', 'time', 'clouds', 'ground', 'trail', 'ratio', 'wave', 'age', 'origin', 'screen', 'letters', 'strike', 'seed']) spot[n] = gl.getUniformLocation(made, n);
  gl.useProgram(made); gl.uniform1i(spot.letters, 2); gl.uniform1i(spot.clouds, 3);
} };
const make = (vertex, fragment) => {
  const made = gl.createProgram(), spot = {};
  for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) { const part = gl.createShader(kind); gl.shaderSource(part, COMMON + text); gl.compileShader(part); gl.attachShader(made, part); }
  gl.linkProgram(made); programs.push({ made, spot }); return { made, spot };
};

function start() {
  gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('EXT_color_buffer_float');
  const ARC = `float jag(float s, float f) { float i = floor(s * f), k = f + seed; return mix(grain(vec2(i, k)), grain(vec2(i + 1., k)), fract(s * f)); }
    float bend(float s) { return .5 * jag(s, 5.) + .26 * jag(s, 13.) + .12 * jag(s, 31.) + .05 * jag(s, 71.); }
    // The wide glow follows a rounded path. If it followed every kink it would show as streaks.
    float sway(float s) { float i = floor(s * 5.), f = fract(s * 5.), k = 5. + seed; f = f * f * (3. - 2. * f); return .5 * mix(grain(vec2(i, k)), grain(vec2(i + 1., k)), f); }
    // One arc from a to b. It is drawn as far as tip, so it is seen to jump from one end to the other.
    float arc(vec2 p, vec2 a, vec2 b, float wide, float glow, float tip, float key, float px) {
      vec2 way = b - a; float len = length(way); way /= len; vec2 r = p - a; float s = dot(r, way) / len; if (s < -.3 || s > 1.3) return 0.;
      float t = clamp(s, 0., 1.), ends = sin(3.1416 * t), pull = pow(max(ends, .0001), .6) * .34 * len, lean = (bend(t + .004 + key) - bend(t - .004 + key)) * pull / (.008 * len);
      float d = length(vec2(abs(dot(r, vec2(-way.y, way.x)) - bend(t + key) * pull) / sqrt(1. + lean * lean), (s - t) * len));
      return step(t, tip) * smoothstep(px * wide, 0., d) + smoothstep(tip + .02, tip - .25 * step(tip, .99) - .001, t) * (glow * (.3 * exp(-d * 60.) + .12 * exp(-length(vec2(dot(r, vec2(-way.y, way.x)) - sway(t + key) * pull, (s - t) * len)) * 11.))); }
    // Where the storm clouds stand, and the moment the bolt meets the light on the ground.
    void storm(out vec2 a, out vec2 b) { bool tall = aspect < 1.; a = tall ? vec2(-.6 * aspect, .5) : vec2(.1 * aspect, .74); b = tall ? vec2(.66 * aspect, .37) : vec2(.76 * aspect, .56); }`;
  const heaven = make(`out vec2 q; void main() { q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; gl_Position = vec4(q, 1, 1); }`,
    `in vec2 q; out vec4 o; uniform float strike, seed, time, age; uniform vec2 origin; uniform sampler2D clouds;
    ${ARC}
    // The middle of the eye that opens, straight above the light.
    vec2 gate() { vec2 a, b; storm(a, b); return vec2(origin.x, mix(a.y, b.y, .45) + .06); }
    float thick(vec2 p, vec2 a, vec2 b) {
      // The storm turns around the place where the beam will come out, and unwinds into its resting shape.
      vec2 eye0 = gate(), v = p - eye0; float coil = 3.4 * pow(1. - clamp(age / 1.9, 0., 1.), 2.2), turn = coil * exp(-length(v) * 1.5); p = eye0 + mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * v;
      float hole = age > 4. ? 0. : smoothstep(.25, ${HIT}, age) * exp(-max(age - ${HIT}, 0.) * 1.1);
      float near = aspect < 1. ? 1.8 : 1.; vec2 u = p * vec2(.3, .46) * near + vec2(time * .0035, 0); float n = texture(clouds, u).r * .72 + texture(clouds, u * 2.7 - vec2(time * .002, .3)).r * .28;
      vec2 da = (p - a) * vec2(1.25, 2.5) * near, db = (p - b) * vec2(1.1, 2.6) * near; float mass = max(exp(-dot(da, da)), exp(-dot(db, db))) + .3 * smoothstep(.6, 1.1, p.y);
      return smoothstep(.0, .3, (n - .5) * 1.5 + mass * .85 - .42 - hole * 1.3 * exp(-dot(v * vec2(1., 1.5), v * vec2(1., 1.5)) * 6.)) * smoothstep(.16, .42, p.y); }
    void main() { vec3 d = normalize(vec3(q.x * aspect / lens.z, q.y / lens.z, -1)); float up = cos(lens.y) * d.y + sin(lens.y) * d.z, px = 2. * fwidth(q.y);
    vec4 at = project(lamp); float warm = exp(-pow((q.x - at.x / at.w) * max(aspect * 1.5, 1.15), 2.));
    vec3 c = sky(up) * (1.05 - .62 * smoothstep(0., 1.5, abs(q.x - .42))); vec2 s = floor(gl_FragCoord.xy / 2.); float star = step(.9988, grain(s) + .5) * smoothstep(.1, .5, up); c += star * .3 * (grain(s + 7.) + .7);
    // The only warm part of the sky is above the light, and it moves with it.
    c = mix(c, vec3(.74, .4, .1), warm * exp(-pow(max(up + .1, 0.) * 9.5, 2.)) * .62);
    if (q.y > .02) {
      // Two storm clouds. On a tall screen they close in and sit under the name.
      vec2 p = vec2(q.x * aspect, q.y), a, b; storm(a, b);
      float body = thick(p, a, b);
      float under = clamp((body - thick(p - vec2(0, .07), a, b)) * .9 + .12, 0., 1.), top = clamp((body - thick(p + vec2(-.03, .06), a, b)) * .8, 0., 1.);
      vec3 cloud = vec3(.012, .024, .042) + vec3(.03, .055, .085) * top + mix(vec3(.085, .14, .21), vec3(.52, .29, .08), warm * .7) * under * smoothstep(1., .25, q.y);
      float live = strike < 0. || strike > 1.6 ? 0. : 1.;
      if (live > 0.) {
        // The charge lights the first cloud from inside, crosses the gap, then lights the second. One swell and one long fade: no flicker.
        float tip = clamp(strike / .1, 0., 1.), first = smoothstep(0., .07, strike) * exp(-strike * 2.7), second = smoothstep(.05, .15, strike) * exp(-max(strike - .1, 0.) * 2.7);
        vec2 to = normalize(mix(a, b, .5) - p); float rim = clamp((body - thick(p + to * .05, a, b)) * 1.6, 0., 1.);
        vec2 fa = (p - a) * vec2(1., 1.5), fb = (p - b) * vec2(1., 1.5); float inside = first * exp(-dot(fa, fa) * 7.) + second * exp(-dot(fb, fb) * 7.), wide = first * exp(-length(fa) * 2.2) + second * exp(-length(fb) * 2.2);
        float puff = .3 + texture(clouds, p * .9 + .2).r * 1.1; cloud += vec3(.52, .66, .95) * (inside * puff * puff * 1.5 + wide * (.16 + rim * 1.25)); c += vec3(.16, .24, .38) * wide * .8 * smoothstep(.02, .3, q.y);
        float hot = exp(-strike * 3.8) * 1.5, cloak = 1. - body * .4; vec2 m = mix(a, b, .42), n = mix(a, b, .7);
        float l = arc(p, a, b, 2.4, 1.5, tip, 0., px) + .5 * arc(p, m, m + (b - a) * vec2(.2, 0) - vec2(0, .24), 1., .4, clamp(strike / .1 - .5, 0., 1.), 3., px) + .45 * arc(p, n, n + (b - a) * vec2(.3, 0) + vec2(0, .2), 1., .4, clamp(strike / .1 - .8, 0., 1.), 7., px) + .5 * arc(p, a, a + vec2(-.3 * min(aspect, 1.3), .1), 1.1, .4, tip, 11., px);
        c = mix(c, cloud, body * .94) + vec3(.86, .93, 1.) * l * hot * cloak * 1.5;
      } else c = mix(c, cloud, body * .94);
      if (age < 2.6) {
        vec2 g = gate(); float room = min(1., aspect * .5 + .35);
        // The aurora: three curtains that the opening eye pulls in.
        float shine = smoothstep(0., .22, age) * (1. - smoothstep(.55, 1.15, age));
        if (shine > 0.) { float x = g.x + (p.x - g.x) * (1. + 2.2 * smoothstep(.25, .85, age)); vec3 veil = vec3(0);
          for (int i = 0; i < 3; i++) { float k = float(i), d = p.y - (.3 + k * .17 + .09 * sin(x * 2.1 + k * 2.3 + age * 2.) + .04 * sin(x * 5.3 - k + age * 3.)); float ray = textureLod(clouds, vec2(x * 1.3 + k * .31, .2 + age * .06), 0.).r, wash = textureLod(clouds, vec2(x * .35 - k * .4, .6 + d * .2), 0.).r; d += (ray - .5) * .16; veil += prism(.36 + k * .13 + d * .9) * smoothstep(0., .13, d) * exp(-d * 5.) * smoothstep(.2, .8, ray * .55 + wash * .6) * 1.9; }
          c += veil * shine * .34; }
        // The eye: a round gate seen from below. Its rim runs through every colour.
        float open = smoothstep(.2, ${HIT}, age), gone = exp(-max(age - ${HIT + .25}, 0.) * 2.6) * smoothstep(.15, .45, age), size = .36 * room * open; vec2 f = (p - g) * vec2(1., 2.3); float ring = length(f), ang = atan(f.y, f.x) * .15915;
        float fibre = textureLod(clouds, vec2(ang * 3. + age * .5, ring * .8 - age * .9), 0.).r;
        float curl = textureLod(clouds, vec2(ang * 2. - age * .25, ring * 1.6 + .3), 0.).r; ring += (curl - .5) * .16;
        c += prism(ang + ring * 1.4 - age * .7) * gone * ((exp(-pow((ring - size) / (.03 + .05 * fibre), 2.)) * 1.2 + exp(-abs(ring - size) * 9.) * .3) * (.25 + fibre * 1.3) + smoothstep(size, size * .1, ring) * fibre * .5);
      }
    }
    o = vec4(grade(c, age) + grain(gl_FragCoord.xy) * .012, 1); }`);
  // The clouds are worked out once, into a tile that repeats. Each frame only reads it.
  const vapour = make(`out vec2 q; void main() { q = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(q * 2. - 1., 0, 1); }`,
    `in vec2 q; out vec4 o; float spot(vec2 i, float f) { return grain(mod(i, f) + f * .37) + .5; }
    float puff(vec2 p, float f) { vec2 i = floor(p * f), a = fract(p * f); a = a * a * a * (a * (a * 6. - 15.) + 10.); return mix(mix(spot(i, f), spot(i + vec2(1, 0), f), a.x), mix(spot(i + vec2(0, 1), f), spot(i + 1., f), a.x), a.y); }
    float heap(vec2 p) { float v = 0., k = .5, f = 4.; for (int n = 0; n < 6; n++) { float b = puff(p, f); v += k * (n < 1 ? b : 1. - abs(b * 2. - 1.)); k *= .52; f *= 2.; } return v; }
    void main() { vec2 w = vec2(puff(q, 4.), puff(q + .5, 4.)) * .12; o = vec4(vec3(heap(q + w)), 1); }`);
  const hills = make(`layout(location = 0) in vec2 a; uniform sampler2D ground; out vec3 p; void main() { p = vec3(a.x * ${CELL} + ${LEFT}., texelFetch(ground, ivec2(a), 0).r, a.y * ${CELL} + ${BACK}.); gl_Position = project(p); }`,
    `in vec3 p; uniform sampler2D ground, trail; uniform float wave, strike, age; out vec4 o;
    float h(vec2 u) { return texture(ground, u).r; }
    void main() { vec2 u = (p.xz - vec2(${LEFT}., ${BACK}.)) / ${CELL} / vec2(${W}., ${H}.) + .5 / vec2(${W}., ${H}.), e = 1.1 / vec2(${W}., ${H}.);
    vec3 n = normalize(vec3(h(u - vec2(e.x, 0)) - h(u + vec2(e.x, 0)), ${CELL} * 2.2, h(u - vec2(0, e.y)) - h(u + vec2(0, e.y))));
    vec3 v = normalize(eye - p), to = lamp + vec3(0, .55, 0) - p; float far = length(eye - p), near = length(to);
    vec3 c = vec3(.007, .016, .029) + vec3(.07, .13, .2) * pow(max(dot(n, normalize(vec3(-.55, .42, -.72))), 0.), 1.4);
    c += vec3(.13, .21, .3) * pow(1. - clamp(dot(n, v), 0., .999), 4.) * .32;
    float hit = strike < 0. ? 0. : smoothstep(.12, .19, strike) * exp(-max(strike - .19, 0.) * 2.6);
    c += vec3(1., .61, .2) * max(dot(n, to / near), 0.) * (.95 + hit * 3.4) / (.35 + near * near * 1.5);
    vec2 cell = abs(fract(p.xz * 5.) - .5); float dot1 = smoothstep(.09, .02, length(cell)) * smoothstep(11., 4., far); c += dot1 * vec3(.04, .075, .11);
    float t = texture(trail, u).r, wide = textureLod(trail, u, 3.4).r; float line = 1. - exp(-t * .3), thin = 1. - exp(-t * 1.6), halo = 1. - exp(-wide * .5);
    c += vec3(.6, .33, .1) * thin * thin * .34 + vec3(1.25, .87, .4) * pow(max(line, 1e-4), 2.6) * 1.3 + vec3(.5, .25, .05) * halo * .2;
    float ring = exp(-pow((length(p.xz - lamp.xz) - wave * 8.) * 1.5, 2.)) * smoothstep(1.7, .1, wave); c += vec3(1., .72, .32) * ring * (thin * 1.1 + .1);
    // The mark burned into the ground: broken arcs that spread as the route search spreads, then cool from white to ember.
    float since = age - ${HIT};
    if (since > 0. && age < 4.4) { vec2 m = p.xz - lamp.xz; float r = length(m);
      if (r < 3.6) { float row = floor(r / .3), at = abs(fract(r / .3) - .5) * .3, parts = 5. + floor((grain(vec2(row, 1.)) + .5) * 9.), turn = (atan(m.y, m.x) * .15915 + grain(vec2(row, 2.)) + since * .03 * (mod(row, 2.) * 2. - 1.)) * parts, cut = abs(fract(turn) - .5), on = step(.3, grain(vec2(row, floor(mod(turn + parts * 4., parts)))) + .5), w = .006 + far * .0014;
        float line = on * smoothstep(w * 2., w * .6, at) * smoothstep(.49, .47, cut) + on * smoothstep(w * 2.2, w, (.5 - cut) * r * 6.2832 / parts) * step(at, .15);
        c += mix(vec3(1., .84, .5) * 1.7, vec3(1., .36, .08) * .9, clamp(since * 1.3, 0., 1.)) * line * smoothstep(.45, .75, n.y) * smoothstep(r - .1, r + .5, since * 11.) * smoothstep(3.6, 2.4, r) * smoothstep(.1, .3, r) * exp(-since * .55) * (1. - smoothstep(3., 4.3, age)); } }
    // The charge leaves the light as yellow lightning and runs out along every worn path.
    if (hit > 0.) { float out1 = length(p.xz - lamp.xz), front = (strike - .16) * 15.; c += vec3(1.5, 1., .34) * hit * thin * thin * smoothstep(front, front - 1.6, out1) * 1.5; }
    if (strike >= 0.) c += vec3(.1, .16, .22) * exp(-strike * 5.2) * smoothstep(0., .06, strike) * max(dot(n, normalize(vec3(.35, .5, -.8))), 0.);
    float mist = 1. - exp(-pow(max(far - 5., 0.) * .085, 1.7)); vec3 air = mix(vec3(.028, .068, .11), vec3(.085, .145, .21), smoothstep(11., 17., far)); c = mix(c, air, mist * .82);
    o = vec4(grade(c, age) + grain(gl_FragCoord.xy) * .014, 1); }`);
  const walkers = make(`layout(location = 0) in vec3 a; uniform sampler2D ground; uniform float ratio; out float lit; void main() { vec2 u = (a.xy - vec2(${LEFT}., ${BACK}.)) / ${CELL} / vec2(${W}., ${H}.) + .5 / vec2(${W}., ${H}.); gl_Position = project(vec3(a.x, textureLod(ground, u, 0.).r + .025, a.y)); lit = min(1., a.z * 1.2) * smoothstep(20., 6., gl_Position.w); gl_PointSize = clamp(ratio * 17. / gl_Position.w, 1., 7. * ratio); }`,
    `in float lit; out vec4 o; void main() { float d = length(gl_PointCoord - .5); o = vec4(vec3(1., .88, .58) * smoothstep(.5, .05, d) * lit * .8, 0); }`);
  const flame = make(`uniform float ratio, strike; out float hit; void main() { hit = strike < 0. ? 0. : smoothstep(.12, .19, strike) * exp(-max(strike - .19, 0.) * 3.); gl_Position = project(lamp + vec3(0, .16, 0)); gl_PointSize = min(ratio * 1500. / gl_Position.w, 500. * ratio); }`,
    `in float hit; out vec4 o; void main() { float d = length(gl_PointCoord - .5) * 2.; float g = pow(max(1. - d, 0.), 3.2) * (.34 + hit * 1.3) + smoothstep(.055, .025, d) * 1.2; o = vec4(vec3(1., .77, .36) * g, 0); }`);

  // The bolt from the clouds to the light. It leaves the sky white, meets the light and turns yellow, then throws short arcs over the ground.
  const bolt = make(`uniform vec2 origin; out vec2 p; void main() { vec2 a, b; bool tall = aspect < 1.; a = tall ? vec2(-.6 * aspect, .5) : vec2(.1 * aspect, .74); b = tall ? vec2(.66 * aspect, .37) : vec2(.76 * aspect, .56);
    vec2 top = mix(a, b, .45), low = min(top, origin) - vec2(1.15, .6), high = vec2(max(top.x, origin.x) + 1.15, 1.02); p = mix(low, high, vec2(gl_VertexID & 1, gl_VertexID >> 1)); gl_Position = vec4(p.x / aspect, p.y, 0, 1); }`,
    `in vec2 p; out vec4 o; uniform vec2 origin; uniform float strike, seed, time; uniform sampler2D clouds, letters;
    ${ARC}
    void main() { vec2 a, b; storm(a, b); vec2 top = mix(a, b, .45), way = origin - top; float px = 2. * fwidth(p.y), t = clamp(dot(p - top, way) / dot(way, way), 0., 1.);
      float tip = clamp((strike - .07) / .1, 0., 1.), fade = exp(-max(strike - .17, 0.) * 3.3), l = arc(p, top, origin, 3., 1.6, tip, 5., px);
      vec2 m = mix(top, origin, .38), n = mix(top, origin, .62); l += .45 * arc(p, m, m + vec2(-.24, -.2), 1.2, .5, clamp((strike - .11) / .06, 0., 1.), 2., px) + .4 * arc(p, n, n + vec2(.22, -.15), 1.2, .5, clamp((strike - .13) / .06, 0., 1.), 9., px);
      vec3 c = mix(vec3(.86, .93, 1.), vec3(1., .76, .26), clamp(smoothstep(.3, .95, t) + smoothstep(.15, .4, strike), 0., 1.)) * l * 1.7;
      float reach = clamp((strike - .16) / .16, 0., 1.), k = min(1., aspect * .9 + .3), g = 0.;
      if (reach > 0.) { g += arc(p, origin, origin + vec2(-.5, -.12) * k, 1.8, .8, reach, 1., px) + arc(p, origin, origin + vec2(.52, .02) * k, 1.8, .8, reach, 4., px) + arc(p, origin, origin + vec2(-.3, .13) * k, 1.4, .6, reach, 8., px) + arc(p, origin, origin + vec2(.24, -.3) * k, 1.8, .8, reach, 6., px) + arc(p, origin, origin + vec2(-.2, -.32) * k, 1.4, .6, reach, 12., px); }
      c = (c + vec3(1., .74, .22) * g * 1.15) * fade;
      // The bridge: a white core with every colour streaming down its sides. It flares into the open eye above, and turns to gold where it meets the ground.
      float drop = mix(1.1, origin.y, clamp((strike - .1) / .07, 0., 1.)), wide = max(.004, .062 * min(1., aspect * .6 + .22) * smoothstep(.1, .19, strike) * (1. - smoothstep(.5, .98, strike))), x = p.x - origin.x, sill = top.y + .06, flare = 1. + 1.5 * pow(smoothstep(-.3, .04, p.y - sill), 2.), dx = abs(x) / wide / flare, on = step(.1, strike) * smoothstep(drop - .03, drop + .02, p.y) * (1. - smoothstep(.7, 1., strike)) * (1. - .97 * smoothstep(-.06, .15, p.y - sill));
      if (on > 0. && dx < 14.) {
        float low = smoothstep(.42, .0, p.y - origin.y), lane = x / wide / flare, flow = .55 + .9 * texture(clouds, vec2(x * 2.4, p.y * .22 + strike * 2.6)).r;
        float thread = textureLod(clouds, vec2(lane * .16 + .3, p.y * .07 + strike * 1.5), 0.).r, fine = textureLod(clouds, vec2(lane * .43 + .1, p.y * .05 + strike * 2.3), 0.).r;
        vec3 hue = mix(prism(lane * .115 + p.y * .22 - strike * .55), vec3(1., .7, .22), low * .8);
        float core = abs(x) / wide; c += on * (vec3(1.) * exp(-core * core * 2.8) * flow * 1.9 * (1. - smoothstep(-.2, .06, p.y - sill)) + hue * (exp(-dx * .62) * smoothstep(.25, .85, thread * .6 + fine * .55) * 1.7 + exp(-dx * .27) * .17));
        vec2 grid = vec2(x / .026, p.y / .05 + strike * (13. + 5. * grain(vec2(floor(x / .026), 3.)))), cell = floor(grid); float pick = floor((grain(cell) + .5) * 90.) + 3.;
        c += on * texture(letters, (vec2(mod(pick, 16.), floor(pick / 16.)) + vec2(fract(grid.x), 1. - fract(grid.y))) / vec2(16., 6.)).a * smoothstep(.9, 1.6, dx) * smoothstep(4.6, 1.8, dx) * mix(vec3(.85, .93, 1.), vec3(1., .82, .4), low) * .8;
      }
      // Dust, thrown out low over the ground and lit by the landing.
      float since = strike - .17;
      if (since > 0.) { vec2 f = (p - origin) * vec2(1., 2.7); float ring = length(f), far = 1.05 * (1. - exp(-since * 3.4)), puff = texture(clouds, vec2(atan(f.y, f.x) * .4775, ring * .55 - far * .5)).r;
        c += mix(vec3(1., .72, .36), vec3(.42, .36, .34), clamp(since * 1.6, 0., 1.)) * smoothstep(.34, .8, puff) * exp(-pow((ring - far) / (.09 + since * .3), 2.)) * exp(-since * 2.7) * .95; }
      vec2 rim = smoothstep(vec2(1.15), vec2(.95), abs(p - vec2(origin.x, p.y))); o = vec4(c * rim.x, 0); }`);
  // The charge that is left jumps from the light to the name and crawls over it.
  const crackle = make(`uniform vec2 origin; uniform vec4 box; out vec2 p; void main() { p = mix(min(origin, box.xy) - .3, max(origin, box.zw) + .3, vec2(gl_VertexID & 1, gl_VertexID >> 1)); gl_Position = vec4(p.x / aspect, p.y, 0, 1); }`,
    `in vec2 p; out vec4 o; uniform vec2 origin; uniform vec4 box; uniform float age, seed;
    ${ARC}
    void main() { float t = age - ${LAND - .14}, px = 2. * fwidth(p.y), h = box.w - box.y, l = 0.; vec2 near = vec2(box.z, mix(box.y, box.w, .45));
      l += arc(p, origin, near, 2.2, 1.3, clamp(t / .12, 0., 1.), 21., px) * exp(-max(t - .12, 0.) * 6.);
      float run = clamp((t - .1) / .22, 0., 1.), left = exp(-max(t - .2, 0.) * 3.2);
      if (run > 0.) l += left * (arc(p, near, vec2(box.x, box.w - h * .1), 1.5, .8, run, 24., px) + .8 * arc(p, near, vec2(box.x + h * .2, box.y + h * .1), 1.3, .7, run, 28., px) + .7 * arc(p, near, near + vec2(h * .9, h * .7), 1.2, .5, run, 31., px) + .7 * arc(p, vec2(box.x, mix(box.y, box.w, .5)), vec2(box.x - h * .5, box.w + h * .6), 1.2, .5, clamp((t - .28) / .1, 0., 1.), 35., px));
      o = vec4(vec3(1., .77, .3) * l * 1.5, 0); }`);

  // The arrival. Code leaves the light in whole lines, golden points lift off the paths, and both land in the name.
  const glyphs = make(`layout(location = 0) in vec4 way; layout(location = 1) in vec4 kind; layout(location = 2) in vec3 when;
    uniform vec2 origin, screen; uniform float age, ratio; out float lit, code, tone, turn;
    void main() { float a = clamp((age - ${HIT} - when.x) / .5, 0., 1.), b = clamp((age - ${HIT + .62} - when.y) / .66, 0., 1.); b = 1. - pow(1. - b, 1.35); float spark = step(2.5, kind.y); if (spark > .5) a = 1.; a = 1. - pow(1. - a, 5.); b = b < .5 ? 4. * b * b * b : 1. - pow(2. - 2. * b, 3.) / 2.;
    vec2 open = way.xy + (way.xy - origin) * .035 * max(age - ${HIT}, 0.), p = mix(mix(origin, open, a), way.zw, b), side = way.zw - open; p += vec2(-side.y, side.x) * sin(b * 3.1416) * when.z;
    gl_Position = vec4(p.x / screen.x * 2. - 1., 1. - p.y / screen.y * 2., 0, 1); gl_PointSize = mix(mix(3., kind.z, a), kind.w, b) * ratio * 1.25;
    lit = mix(smoothstep(0., .25, a), smoothstep(0., .12, b), spark) * (1. - smoothstep(${LAND + .12}, ${LAND + .36}, age)); code = kind.x; tone = kind.y; turn = 1. - b; }`,
    `in float lit, code, tone, turn; uniform sampler2D letters; out vec4 o;
    void main() { vec2 cell = vec2(mod(code, 16.), floor(code / 16.)); float a = (tone > 2.5 ? smoothstep(.5, .16, length(gl_PointCoord - .5)) : texture(letters, (cell + gl_PointCoord) / vec2(16., 6.)).a) * lit;
    vec3 c = tone < .5 ? vec3(.93, .96, .95) : tone < 1.5 ? vec3(1., .77, .34) : tone < 2.5 ? vec3(.52, .77, 1.) : vec3(1., .71, .26); c = mix(vec3(1., .75, .32), c, turn); o = vec4(c * a, a * (tone > 2.5 ? .85 : 1.)); }`);

  const points = new Float32Array(W * H * 2), index = new Uint32Array((W - 1) * (H - 1) * 6); let c = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { points.set([i, j], (j * W + i) * 2); if (i < W - 1 && j < H - 1) { const k = j * W + i; index.set([k, k + 1, k + W, k + 1, k + W + 1, k + W], c); c += 6; } }
  const mesh = gl.createVertexArray(); gl.bindVertexArray(mesh); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  const crowd = gl.createVertexArray(), crowdData = gl.createBuffer(); gl.bindVertexArray(crowd); gl.bindBuffer(gl.ARRAY_BUFFER, crowdData); gl.bufferData(gl.ARRAY_BUFFER, dots.byteLength, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const empty = gl.createVertexArray();
  const sheet = (unit, w, h, small) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, small ? 6 : 1, gl.R16F, w, h); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); };
  sheet(0, W, H, false); sheet(1, TW, TH, true);

  const bake = () => {
    const tile = gl.createTexture(), frame = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tile); gl.texStorage2D(gl.TEXTURE_2D, 10, gl.RGBA8, 512, 512); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tile, 0); gl.viewport(0, 0, 512, 512); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(empty); gl.useProgram(vapour.made); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(frame); gl.generateMipmap(gl.TEXTURE_2D);
  };
  const page = document.createElement('canvas'), pen = page.getContext('2d', { willReadFrequently: true }); page.width = 1024; page.height = 384;
  pen.font = '600 50px ui-monospace, Menlo, Consolas, monospace'; pen.textAlign = 'center'; pen.textBaseline = 'middle'; pen.fillStyle = '#fff';
  for (let n = 0; n < 95; n++) pen.fillText(String.fromCharCode(32 + n), n % 16 * 64 + 32, (n >> 4) * 64 + 33);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, page); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const flight = gl.createVertexArray(), flightData = gl.createBuffer(); gl.bindVertexArray(flight); gl.bindBuffer(gl.ARRAY_BUFFER, flightData);
  [[4, 0], [4, 16], [3, 32]].forEach(([size, skip], n) => { gl.enableVertexAttribArray(n); gl.vertexAttribPointer(n, size, gl.FLOAT, false, 44, skip); });
  const title = land.querySelector('h1'), word = /\b(?:function|const|let|for|if|return|Math)\b|\d*\.?\d+/g;
  let burst = -1, letters = 0, place = [0, 0, 1, 1];

  // The text is the source of the three functions that run this landscape.
  const source = [solve, walk, shape].flatMap(part => String(part).split('\n')).flatMap(line => line.split(/(?<=;) /)).map(line => line.trim()).filter(line => line.length > 14 && !line.startsWith('//'));
  const root = document.documentElement, intro = land.querySelector('.me p'), words = intro.textContent;
  function lines() {
    intro.innerHTML = words.split(' ').map(one => `<span>${one}</span>`).join(' '); const rows = [];
    for (const one of intro.children) { const last = rows.at(-1); if (last && Math.abs(last.top - one.offsetTop) < 4) last.text += ' ' + one.textContent; else rows.push({ top: one.offsetTop, text: one.textContent }); }
    intro.replaceChildren(...rows.flatMap(({ text }, n) => { const row = document.createElement('span'); row.className = 'line'; row.style.setProperty('--n', n); row.textContent = text; return [row, ' ']; }));
  }
  function arrival() {
    // A late start must not take words away from someone who is already reading them.
    if (!root.classList.contains('ready') && getComputedStyle(title).opacity > 0) return settle();
    root.classList.remove('arrive'); void land.offsetWidth; root.classList.add('arrive', 'ready'); lines();
    const box = canvas.getBoundingClientRect(), style = getComputedStyle(title), range = document.createRange(); range.selectNodeContents(title);
    const name = range.getBoundingClientRect(), step = clamp(name.width / 170, 1.9, 4.4), w = Math.ceil(name.width), h = Math.ceil(name.height);
    const across = x => ((x - box.left) / cw * 2 - 1) * cw / ch, upward = y => 1 - (y - box.top) / ch * 2;
    place = [across(name.left), upward(name.bottom - name.height * .12), across(name.right), upward(name.top + name.height * .12)];
    page.width = w; page.height = h; pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`; pen.textBaseline = 'alphabetic';
    if ('letterSpacing' in pen) pen.letterSpacing = style.letterSpacing;
    const text = pen.measureText(title.textContent), spots = []; pen.scale(w / text.width, 1);
    pen.fillText(title.textContent, 0, (h + text.fontBoundingBoxAscent - text.fontBoundingBoxDescent) / 2);
    const ink = pen.getImageData(0, 0, w, h).data;
    for (let y = step / 2; y < h; y += step) for (let x = step / 2; x < w; x += step) if (ink[((y | 0) * w + (x | 0)) * 4 + 3] > 110) spots.push([name.left - box.left + x + (Math.random() - .5) * step * .7, name.top - box.top + y + (Math.random() - .5) * step * .7]);
    for (let n = spots.length - 1; n > 0; n--) { const m = Math.random() * (n + 1) | 0; [spots[n], spots[m]] = [spots[m], spots[n]]; }

    // Give every line its own free place around the light, clear of the page's text.
    const inside = (item, pad) => { const r = item.getBoundingClientRect(); return [r.left - box.left - pad, r.top - box.top - pad, r.right - box.left + pad, r.bottom - box.top + pad]; };
    const taken = [inside(land.querySelector('.pass'), 14)], small = cw < 700, data = [];
    const see = view(), [ox, oy] = flat(light.x, at(height, light.x, light.z) + .16, light.z, see); let next = 0;
    const most = Math.min(spots.length, small ? 480 : 820);
    for (let n = 0; next < most && n < 400; n++) {
      const whole = source[n % source.length], long = small ? 36 : 58, line = whole.length > long ? whole.slice(0, whole.lastIndexOf(' ', long)) : whole;
      let size = (small ? 9 : 11) + (n % 7 === 0 ? 1 : Math.pow(Math.random(), 2) * .6) * (small ? 9 : 25), x, y, wide, free = false;
      for (let go = 0; go < 40 && !free; go++) {
        if (go % 10 === 9) size *= .85; wide = line.length * size * .6; x = (small ? 10 : 40) + Math.random() * Math.max(1, cw - wide - (small ? 24 : 84)); y = 42 + Math.random() * (ch - 84);
        free = taken.every(r => x > r[2] || x + wide < r[0] || y - size * .7 > r[3] || y + size * .7 < r[1]);
      }
      if (!free) { if (n < 150) continue; }
      taken.push([x - 8, y - size * .7, x + wide + 8, y + size * .7]);
      const tone = new Uint8Array(line.length); for (const hit of line.matchAll(word)) tone.fill(/\d/.test(hit[0]) ? 2 : 1, hit.index, hit.index + hit[0].length);
      const wait = Math.hypot(x + wide / 2 - ox, y - oy) / Math.hypot(cw, ch) * .26;
      for (let c = 0; c < line.length && next < most; c++) if (line[c] !== ' ') { const [ex, ey] = spots[next++]; data.push(x + (c + .5) * size * .6, y, ex, ey, clamp(line.charCodeAt(c) - 32, 0, 94), tone[c], size, Math.max(5, step * 1.7), wait + c * .002, Math.random() * .2, (Math.random() - .5) * .5); }
    }
    // Golden points, each lifted from a walker's place on the ground, fill the rest of every letter.
    for (const [ex, ey] of spots.slice(next)) {
      let x = ox, y = oy; for (let go = 0; go < 8; go++) { const n = (Math.random() * count | 0) * 3, [u, v] = flat(dots[n], at(height, dots[n], dots[n + 1]), dots[n + 1], see); if (u > 0 && u < cw && v > 0 && v < ch) { x = u; y = v; break; } }
      data.push(x, y, ex, ey, 0, 3, 3, step * 1.75, 0, Math.random() * .24, (Math.random() - .5) * .7);
    }
    letters = data.length / 11; gl.bindBuffer(gl.ARRAY_BUFFER, flightData); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); burst = 0;
  }
  // The drawing loop starts and ends the arrival, so a late timer can never leave the words unseen.
  let waiting = -1, calmed = 0;
  const entering = () => burst >= 0 || waiting >= 0;
  const settle = () => { burst = waiting = -1; dispatchEvent(new Event('arrived')); root.classList.remove('arrive', 'landed', 'ready'); intro.textContent = words; };
  const arriving = replay => {
    if (calm.matches || paused || scrollY > innerHeight / 2 || location.hash && !replay || !replay && !root.classList.contains('arrive')) return settle();
    burst = -1; waiting = calmed = 0; root.classList.remove('landed'); root.classList.add('arrive'); if (replay) root.classList.add('ready');
  };
  const advance = passed => {
    if (waiting >= 0) {
      // A few plain frames first: the font, the shaders and the page settle before anything has to move.
      waiting += passed; if (++calmed < 6 && waiting < .3) return;
      if (waiting < .6 && !document.fonts.check('560 64px Albert')) return;
      waiting = -1; try { arrival(); } catch (error) { settle(); console.error(error); }
    } else if (burst >= 0) {
      burst += Math.min(passed, .05);
      if (burst > LAND && !root.classList.contains('landed')) { root.classList.remove('arrive'); root.classList.add('landed'); }
      if (burst > LAND + 1.88) settle();
    }
  };

  let seed = 4, morph = 1, fresh = true, last = 0, clock = 0, busy = 0, touched = false, paused = false, cw = canvas.clientWidth, ch = canvas.clientHeight, near = true, scale = weak ? .8 : 1, ratio = 1, typical = 16, wait = 2, turn = 0, arrive = calm.matches ? 1 : 0;
  // The picture has a pixel budget, so a dense screen costs little more than a common one.
  const measure = () => { cw = canvas.clientWidth || 1; ch = canvas.clientHeight || 1; ratio = Math.min(devicePixelRatio, 1.5, Math.max(1, Math.sqrt(2.4e6 / (cw * ch)))) * scale; };
  // When frames stay late, first draw fewer pixels (down to one for each point on the screen), then fewer walkers, then a slightly softer picture. Each walker left then marks the ground more, so the paths keep their light.
  const govern = passed => {
    typical += (Math.min(passed, .1) * 1000 - typical) * .04; if (wait > 0) { wait -= passed; return; }
    if (typical < 21 || entering() && typical < 30) return;
    if (ratio > 1) { scale *= Math.max(.8, 1 / ratio); measure(); } else if (count > COUNT / 2) count = count * .75 | 0; else if (ratio > .8) { scale *= .85; measure(); }
    wait = 2; typical = 16;
  };
  measure(); if (weak) count = COUNT * .6 | 0;
  const lean = { x: 0, y: 0, tx: 0, ty: 0 };
  shape(seed, goal); height.set(goal); for (let n = 0; n < COUNT; n++) born(n, true); route();

  const view = () => {
    const tall = ch > cw, ease = 1 - Math.pow(1 - arrive, 4);
    // The landing shakes the ground once, and the shake dies away in a third of a second.
    const after = burst - HIT, jolt = after > 0 && after < .8 ? Math.exp(-after * 8) * .075 : 0, shakeX = Math.sin(after * 41 + 1) * jolt * .6, shakeY = Math.sin(after * 53) * jolt;
    return { eye: [shakeX + lean.x * .5 + (tall ? 1.2 : 0), (tall ? 4.3 : 3.7) + (1 - ease) * 2.4 - lean.y * .15 + shakeY, 6.6 + (1 - ease) * 1.5], lens: [lean.x * .03, (tall ? .2 : .2) + (1 - ease) * .12, tall ? 1.75 : 1.8, 0] };
  };
  const flat = (x, y, z, { eye, lens }) => { const a = x - eye[0], b = y - eye[1], q = z - eye[2], u = Math.cos(lens[0]) * a + Math.sin(lens[0]) * q, v = Math.cos(lens[0]) * q - Math.sin(lens[0]) * a, w = -(Math.sin(lens[1]) * b + Math.cos(lens[1]) * v); return [(u * lens[2] / (cw / ch) / w + 1) / 2 * cw, (1 - (Math.cos(lens[1]) * b - Math.sin(lens[1]) * v) * lens[2] / w) / 2 * ch]; };

  function draw(whole = true) {
    const w = cw * ratio | 0, h = ch * ratio | 0, see = view();
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (fresh) { gl.activeTexture(gl.TEXTURE0); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RED, gl.FLOAT, height); fresh = false; }
    // Trails change slowly, so every second frame is enough.
    if (whole || (turn ^= 1)) { gl.activeTexture(gl.TEXTURE1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TW, TH, gl.RED, gl.FLOAT, worn); gl.generateMipmap(gl.TEXTURE_2D); }
    gl.bindBuffer(gl.ARRAY_BUFFER, crowdData); gl.bufferSubData(gl.ARRAY_BUFFER, 0, dots, 0, count * 3);
    const ly = at(height, light.x, light.z); gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT);
    const use = ({ made, spot }) => { gl.useProgram(made); gl.uniform3fv(spot.eye, see.eye); gl.uniform4fv(spot.lens, see.lens); gl.uniform3f(spot.lamp, light.x, ly, light.z); gl.uniform1f(spot.aspect, cw / ch); gl.uniform1f(spot.time, clock); gl.uniform1f(spot.ratio, ratio); gl.uniform1i(spot.ground, 0); gl.uniform1i(spot.trail, 1); gl.uniform1f(spot.strike, burst < 0 ? -1 : burst - HIT + .17); gl.uniform1f(spot.seed, seed); gl.uniform1f(spot.wave, burst < HIT ? 9 : burst - HIT); gl.uniform1f(spot.age, burst < 0 ? 9 : burst); };
    const [bx, by] = flat(light.x, ly + .16, light.z, see);
    const ox = (bx / cw * 2 - 1) * cw / ch, oy = 1 - by / ch * 2;
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.bindVertexArray(mesh); use(hills); gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_INT, 0);
    // The sky comes second, at the far end, so the card never paints sky that the hills hide.
    gl.depthFunc(gl.LEQUAL); gl.bindVertexArray(empty); use(heaven); gl.uniform2f(heaven.spot.origin, ox, oy); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(crowd); use(walkers); gl.drawArrays(gl.POINTS, 0, count);
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(empty); use(flame); gl.drawArrays(gl.POINTS, 0, 1);
    const late = burst - HIT, warm = letters === 1;
    if (late > -.12 && late < 1.5 || warm) { gl.bindVertexArray(empty); use(bolt); gl.uniform2f(bolt.spot.origin, ox, oy); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    if (burst > LAND - .14 && burst < LAND + 1.4 || warm) { gl.bindVertexArray(empty); use(crackle); gl.uniform2f(crackle.spot.origin, ox, oy); gl.uniform4f(crackle.spot.box, ...place); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    if (burst >= 0) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(flight); use(glyphs); const { spot } = glyphs; gl.uniform2f(spot.origin, bx, by); gl.uniform2f(spot.screen, cw, ch); gl.uniform1f(spot.age, burst); gl.drawArrays(gl.POINTS, 0, letters); }
    gl.depthMask(true); beacon.style.transform = `translate(${bx.toFixed(1)}px,${by.toFixed(1)}px)`;
  }

  // Without motion: work the answer out first, then show it as a still picture.
  function still() { light.x = light.tx; light.z = light.tz; height.set(goal); morph = 1; fresh = true; for (let round = 0; round < 9; round++) { route(); for (let n = 0; n < 34; n++) walk(.06); } draw(); }

  function frame(now) {
    // A very fast screen gets every second frame. An even 60 looks smoother than an uneven 100, and leaves the machine room.
    if (now - last < 10 && now > last) { busy = requestAnimationFrame(frame); return; }
    busy = 0; const passed = (now - last) / 1000, dt = clamp(passed, 0, .04); last = now; clock += dt;
    advance(clamp(passed, 0, .12));
    govern(passed);
    arrive = Math.min(1, arrive + dt / 2.6);
    if (!touched) { light.tx = home + Math.sin(clock * .23) * (home < 2 ? .7 : 1.5); light.tz = -2.6 + Math.sin(clock * .31) * .9; }
    const pull = 1 - Math.exp(-dt * 5), soft = 1 - Math.exp(-dt * 2.5);
    light.x += (light.tx - light.x) * pull; light.z += (light.tz - light.z) * pull; lean.x += (lean.tx - lean.x) * soft; lean.y += (lean.ty - lean.y) * soft;
    if (morph < 1) { morph = Math.min(1, morph + dt / 1.6); const e = morph * morph * (3 - 2 * morph); for (let k = 0; k < height.length; k++) height[k] = from[k] + (goal[k] - from[k]) * e; fresh = true; }
    solve(); walk(dt); draw(false); wake();
  }
  const seen = () => !document.hidden && near;
  function wake() { if (!busy && !paused && !calm.matches && seen()) busy = requestAnimationFrame(frame); }
  const change = () => { if (calm.matches) still(); else if (paused) { still(); } else wake(); };
  const move = (x, z) => { touched = true; const wide = ch > cw ? 2.6 : 6; light.tx = clamp(x, -wide, wide + (wide < 3 ? 1 : 0)); light.tz = clamp(z, -8, 1); };

  // Follow a line from the eye through the pointer until it meets the ground.
  function find(event) {
    const box = canvas.getBoundingClientRect(), see = view(), [yaw, tilt, zoom] = see.lens, a = ((event.clientX - box.left) / box.width * 2 - 1) * box.width / box.height / zoom, b = (1 - (event.clientY - box.top) / box.height * 2) / zoom;
    const y = Math.cos(tilt) * b - Math.sin(tilt), z0 = -Math.cos(tilt) - Math.sin(tilt) * b, dx = Math.cos(yaw) * a - Math.sin(yaw) * z0, dz = Math.cos(yaw) * z0 + Math.sin(yaw) * a;
    for (let t = 3; t < 22; t += .06) { const x = see.eye[0] + dx * t, up = see.eye[1] + y * t, z = see.eye[2] + dz * t; if (up < at(height, x, z) && z > BACK && z < BACK + H * CELL) return [x, z]; }
  }
  // The cue leaves when the visitor scrolls. A click glides down; a key press goes straight there.
  const cue = land.querySelector('.cue');
  const leave = () => cue.classList.toggle('gone', scrollY > 24);
  leave(); addEventListener('scroll', leave, { passive: true });
  cue.addEventListener('click', event => { if (!event.detail || calm.matches) return; event.preventDefault(); document.querySelector('#work').scrollIntoView({ behavior: 'smooth' }); });
  let dragging = false;
  land.addEventListener('pointermove', event => {
    if (event.pointerType === 'mouse') { lean.tx = event.clientX / innerWidth * 2 - 1; lean.ty = event.clientY / innerHeight * 2 - 1; }
    if (paused || calm.matches ? !dragging : event.pointerType !== 'mouse' && !dragging) return;
    if (event.target.closest('a,.tools')) return;
    const spot = find(event); if (spot) { move(...spot); if (paused || calm.matches) change(); }
  });
  land.addEventListener('pointerdown', event => { if (event.target.closest('a,.tools')) return; dragging = true; const spot = event.target !== beacon && find(event); if (spot) { move(...spot); change(); } });
  for (const kind of ['pointerup', 'pointercancel']) addEventListener(kind, () => { dragging = false; });
  beacon.addEventListener('keydown', event => {
    const step = { ArrowLeft: [-.45, 0], ArrowRight: [.45, 0], ArrowUp: [0, -.45], ArrowDown: [0, .45] }[event.key];
    if (step) { event.preventDefault(); move(light.tx + step[0], light.tz + step[1]); change(); }
  });
  land.querySelector('.again').addEventListener('click', event => { from.set(height); shape(seed += 1.37, goal); morph = 0; if (event.detail) arriving(true); change(); });
  hold.addEventListener('click', () => { paused = !paused; hold.setAttribute('aria-pressed', paused); if (paused) { cancelAnimationFrame(busy); busy = 0; settle(); draw(); } else { last = performance.now(); wake(); } });
  const back = () => { if (!busy) last = performance.now(); wake(); };
  document.addEventListener('visibilitychange', back); 
  // Any sign of intent ends the arrival at once: a key, a press, a scroll, focus or the Skip button.
  for (const kind of ['keydown', 'pointerdown', 'wheel', 'scroll', 'focusin']) addEventListener(kind, () => { if (entering()) settle(); }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (burst >= 0) settle(); });
  new IntersectionObserver(([entry]) => { near = entry.isIntersecting; if (near) back(); }).observe(land);
  addEventListener('resize', () => { measure(); if (entering()) settle(); if (paused || calm.matches) draw(); });
  const mode = () => { hold.hidden = calm.matches; if (calm.matches) { settle(); arrive = 1; still(); } else back(); };
  calm.addEventListener('change', mode); const open = () => {
    if (!ready()) return requestAnimationFrame(open);
    // Draw every kind of thing once, unseen, so the card has prepared it all before the arrival.
    try { finish(); measure(); bake(); gl.bindBuffer(gl.ARRAY_BUFFER, flightData); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(11), gl.STATIC_DRAW); burst = 0; letters = 1; draw(); burst = -1; } catch (error) { canvas.hidden = true; plain(); beacon.hidden = tools.hidden = true; settle(); paused = true; return console.error(error); }
    root.classList.add('drawn'); beacon.hidden = tools.hidden = false; arriving(); mode();
  };
  open();
  canvas.addEventListener('webglcontextlost', () => { canvas.hidden = beacon.hidden = tools.hidden = true; root.classList.remove('drawn'); root.classList.add('still'); settle(); paused = true; });
}
const plain = () => { document.documentElement.classList.remove('arrive', 'drawn'); document.documentElement.classList.add('still'); };
if (!gl) plain();
else try { start(); } catch (error) { canvas.hidden = true; plain(); console.error(error); }
}
