// A night landscape that solves a route. Each point of light walks the cheapest way to one light that
// the visitor moves. Steep ground costs more and used ground costs less, so scattered points become paths.
{
// While this page loads, still ridges stand in for the landscape. Each one appears when a real part of the work is done: 1 the page, 2 this file, 3 the ground, 4 the shaders.
const steps = document.documentElement.classList; let built = 1, due = 0;
const ridge = n => { for (; built < n;) { const k = ++built; due = Math.max(performance.now(), due + 120); setTimeout(() => steps.add('s' + k), due - performance.now()); } };
ridge(2);
const land = document.querySelector('.land'), canvas = land.querySelector('canvas'), gl = canvas.getContext('webgl2', { alpha: false, antialias: true });
const beacon = land.querySelector('.beacon'), giant = land.querySelector('.giant'), tools = land.querySelector('.tools'), hold = land.querySelector('.hold');
const calm = matchMedia('(prefers-reduced-motion:reduce)'), phone = matchMedia('(max-width:700px)').matches;
const weak = navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 4 || navigator.connection?.saveData;

// ---- The ground: 240 by 140 cells, seen from above. ----
const W = 240, H = 140, CELL = .1, LEFT = -12, BACK = -10, COUNT = phone ? 4200 : 9000;
const height = new Float32Array(W * H), from = new Float32Array(W * H), goal = new Float32Array(W * H);
const cost = new Float32Array(W * H), reach = new Float32Array(W * H), flow = new Float32Array(W * H * 2);
const TW = W * 2, TH = H * 2, worn = new Float32Array(TW * TH);
const home = innerHeight > innerWidth ? 1.2 : 2.2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

function shape(seed, out) {
  // The noise reuses the same corners many times, so each corner is worked out once.
  const kept = new Float64Array(512 * 256).fill(-1), rough = new Float32Array(W * H);
  const hash = (x, y) => { const k = y * 512 + x; if (kept[k] >= 0) return kept[k]; const v = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453; return kept[k] = v - Math.floor(v); };
  const noise = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * a * (a * (a * 6 - 15) + 10), v = b * b * b * (b * (b * 6 - 15) + 10);
    return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
  };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = i * CELL * .3, y = j * CELL * .3, bend = noise(x * 1.1 + 9, y * 1.1) * .9;
    // Small ridges grow only on large ones, so valleys stay smooth and high ground is rough.
    let sum = 0, size = 1, scale = 1, high = 1;
    for (let o = 0; o < 6; o++) { let n = 1 - Math.abs(noise((x + bend) * scale + o * 17, (y + bend * .6) * scale) * 2 - 1); n *= n; sum += n * size * high; high = clamp(n * 1.5, 0, 1); size *= .5; scale *= 2.1; }
    // High ranges stand at the back and the sides. One open valley winds from the front to the light.
    const far = 1 - j / H, wx = LEFT + i * CELL, wz = BACK + j * CELL, mid = home + Math.sin(wz * .55 + seed) * 1.1 * (1 - far * .4), off = Math.abs(wx - mid) / (phone ? 2.6 : 3.6), open = off < 1 ? off * off * (3 - 2 * off) : 1;
    rough[j * W + i] = Math.pow(Math.max(0, sum / 1.75 - .1), 1.35) * (1.25 + Math.pow(far, 1.3) * 2.9) * (.22 + .78 * Math.max(open, far > .72 ? (far - .72) * 3.4 : 0));
  }
  // One light smoothing pass takes away the needles that one grid cell can make.
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i, l = i ? -1 : 0, e = i < W - 1 ? 1 : 0, u = j ? -W : 0, d = j < H - 1 ? W : 0; out[k] = rough[k] * .36 + (rough[k + l] + rough[k + e] + rough[k + u] + rough[k + d]) * .11 + (rough[k + l + u] + rough[k + e + u] + rough[k + l + d] + rough[k + e + d]) * .05; }
}
const at = (map, x, z) => {
  const u = clamp((x - LEFT) / CELL, 0, W - 1.01), v = clamp((z - BACK) / CELL, 0, H - 1.01), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * W + i;
  return (map[k] * (1 - a) + map[k + 1] * a) * (1 - b) + (map[k + W] * (1 - a) + map[k + W + 1] * a) * b;
};

// ---- The route: distance to the light over uneven ground (fast sweeping method). ----
const light = { x: home, z: -2.6, tx: home, tz: -2.6 };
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
// The arrival, in seconds. The height values light up on a flat field. At RAISE the field rises into a grid of mountains while the storm opens above the light.
// A giant made of cloud forms there. At HIT his staff, the bolt and a column of light land, and rock and snow spread out from the strike. At RISE the same values lift off the ground and build the name, which is complete at LAND.
// The shaders print sums of these. A sum must not be a whole number, because GLSL would read it as an integer.
// The clip of the giant starts at ENTER. His staff reaches the ground 1.62 seconds later, at HIT.
const RAISE = .5, ENTER = .7, HIT = 2.32, RISE = 3.37, LAND = 4.58;
const SUN = 'normalize(vec3(.78, .43, -.2))';
const COMMON = `#version 300 es
precision highp float; precision highp sampler2D;
uniform vec3 eye, lamp; uniform vec4 lens; uniform float aspect;
vec4 project(vec3 p) { vec3 q = p - eye; float x = cos(lens.x) * q.x + sin(lens.x) * q.z, z = cos(lens.x) * q.z - sin(lens.x) * q.x;
  float y = cos(lens.y) * q.y - sin(lens.y) * z, w = -(sin(lens.y) * q.y + cos(lens.y) * z); return vec4(x * lens.z / aspect, y * lens.z, w * 1.004 - .2, w); }
vec3 sky(float up) { vec3 c = mix(vec3(.34, .47, .6), vec3(.13, .27, .45), smoothstep(-.06, .13, up)); return mix(c, vec3(.026, .078, .175), smoothstep(.08, .4, up)); }
// How much daylight there is: dusk while the land is built, then full day.
float day(float age) { return mix(.36, 1., smoothstep(${LAND - .9}, ${LAND + 1.3}, age)); }
// How far the ground has risen here, and how far the finished ground has passed this place. Both start at the light.
float grown(vec2 at, float age) { return 1. - pow(1. - clamp((age - ${RAISE} - distance(at, lamp.xz) * .03) / .62, 0., 1.), 3.); }
float passed(vec2 at, float age) { return (age < ${HIT} ? -1. : 22. * pow((age - ${HIT}) / .95, 1.5)) - distance(at, lamp.xz); }
float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5) - .5; }
// The film grade: a soft shoulder, blue in the shadows, a little more colour.
vec3 grade(vec3 c) { c = c * (1. + c * .16) / (1. + c); c = pow(c, vec3(.9, .885, .87)) * 1.34;
  float l = dot(c, vec3(.25, .65, .1)); c = mix(vec3(l), c, 1.12); c += vec3(-.004, .001, .012) * (1. - smoothstep(0., .35, l)); return max(c, 0.); }
`;
// Every shader starts to compile at once. `ready` asks, without waiting, whether the card has finished.
const programs = [], parallel = gl?.getExtension('KHR_parallel_shader_compile');
const ready = () => !parallel || programs.every(({ made }) => gl.getProgramParameter(made, parallel.COMPLETION_STATUS_KHR));
const finish = () => { for (const { made, spot } of programs) {
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(made));
  for (const n of ['eye', 'lamp', 'lens', 'aspect', 'box', 'time', 'clouds', 'ground', 'trail', 'ratio', 'age', 'screen', 'letters', 'relief', 'origin', 'strike', 'seed']) spot[n] = gl.getUniformLocation(made, n);
  gl.useProgram(made); gl.uniform1i(spot.letters, 2); gl.uniform1i(spot.clouds, 3); gl.uniform1i(spot.relief, 4); gl.uniform1i(spot.ground, 0); gl.uniform1i(spot.trail, 1);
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
    float thick(vec2 p, vec2 a, vec2 b) {
      // The storm turns around the place where the light will come out, and unwinds into its resting shape.
      vec2 mid = mix(a, b, .45), v = p - mid; float coil = 3.4 * pow(1. - clamp(age / ${HIT + .9}, 0., 1.), 2.2), turn = coil * exp(-length(v) * 1.5); p = mid + mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * v;
      float near = aspect < 1. ? 1.8 : 1.; vec2 u = p * vec2(.3, .46) * near + vec2(time * .0035, 0); float n = texture(clouds, u).r * .72 + texture(clouds, u * 2.7 - vec2(time * .002, .3)).r * .28;
      vec2 da = (p - a) * vec2(1.25, 2.5) * near, db = (p - b) * vec2(1.1, 2.6) * near; float mass = max(exp(-dot(da, da)), exp(-dot(db, db))) + .3 * smoothstep(.6, 1.1, p.y);
      return smoothstep(.0, .3, (n - .5) * 1.5 + mass * .85 - .42) * smoothstep(.16, .42, p.y); }
    void main() { vec3 d = normalize(vec3(q.x * aspect / lens.z, q.y / lens.z, -1)); float up = cos(lens.y) * d.y + sin(lens.y) * d.z, px = 2. * fwidth(q.y);
    vec4 at = project(lamp); float warm = exp(-pow((q.x - at.x / at.w) * max(aspect * 1.5, 1.15), 2.));
    float light = day(age), side = q.x * aspect; vec3 c = sky(up); vec2 s = floor(gl_FragCoord.xy / 2.); float star = step(.9988, grain(s) + .5) * smoothstep(.12, .5, up) * (1. - light * .8); c += star * .5 * (grain(s + 7.) + .7);
    // Morning light on the side of the sun, and three far ranges that stand in the haze.
    float glow = exp(-pow((q.x - .62) * 1.25, 2.)); c = mix(c, vec3(.98, .7, .46), glow * exp(-pow(max(up + .02, 0.) * 8.5, 2.)) * .62);
    for (int i = 0; i < 3; i++) { float k = float(i), x = d.x / -d.z * (.17 + k * .05) + k * .37; float top = textureLod(clouds, vec2(x, .13 + k * .21), 1.).r * .66 + textureLod(clouds, vec2(x * 3.7, .4 + k * .17), 0.).r * .34;
      float line = -.09 - k * .04 + pow(max(top - .2, 0.), 1.3) * (.42 - k * .05), body = smoothstep(-px * .5, px * .5, line - up), snow = smoothstep(.05, -.05, line - up - .03 - .05 * textureLod(clouds, vec2(x * 7., up * 5.), 1.).r);
      vec3 tone = mix(vec3(.2, .33, .47), vec3(.115, .2, .31), k * .5); tone = mix(tone, mix(vec3(.5, .6, .72), vec3(.95, .74, .58), glow * .8), snow * (.34 + k * .1)); tone = mix(tone, vec3(.36, .47, .58), smoothstep(.02, .15, line - up) * .75); c = mix(c, tone, body); }
    c *= light * (1. - .56 * smoothstep(.25, -.7, q.x) * smoothstep(-.16, .02, up));
    // The sky stays dark over the grid, shows its storm before the strike, and clears once the land is built.
    float shown = .4 * smoothstep(${HIT - 1.}, ${HIT - .3}, age) + .6 * smoothstep(${HIT + .15}, ${HIT + 1.}, age); c *= shown; c += vec3(.004, .009, .018);
    if (q.y > .02) {
      // Two storm clouds. On a tall screen they close in and sit under the name.
      vec2 p = vec2(q.x * aspect, q.y), a, b; storm(a, b);
      float body = thick(p, a, b);
      float under = clamp((body - thick(p - vec2(0, .07), a, b)) * .9 + .12, 0., 1.), top = clamp((body - thick(p + vec2(-.03, .06), a, b)) * .8, 0., 1.);
      vec3 cloud = (vec3(.06, .115, .19) + vec3(.2, .25, .31) * top + mix(vec3(.16, .22, .3), vec3(.85, .53, .3), glow * .8) * under * smoothstep(1.1, .2, q.y)) * light * shown;
      float live = strike < 0. || strike > 1.6 ? 0. : 1.;
      if (live > 0.) {
        // The charge lights the first cloud from inside, crosses the gap, then lights the second. One swell and one long fade: no flicker.
        float tip = clamp(strike / .1, 0., 1.), first = smoothstep(0., .07, strike) * exp(-strike * 2.7), second = smoothstep(.05, .15, strike) * exp(-max(strike - .1, 0.) * 2.7);
        vec2 to = normalize(mix(a, b, .5) - p); float rim = clamp((body - thick(p + to * .05, a, b)) * 1.6, 0., 1.);
        vec2 fa = (p - a) * vec2(1., 1.5), fb = (p - b) * vec2(1., 1.5); float inside = first * exp(-dot(fa, fa) * 7.) + second * exp(-dot(fb, fb) * 7.), wide = first * exp(-length(fa) * 2.2) + second * exp(-length(fb) * 2.2);
        float puff = .3 + texture(clouds, p * .9 + .2).r * 1.1; cloud += vec3(.52, .66, .95) * (inside * puff * puff * 1.5 + wide * (.16 + rim * 1.25)); c += vec3(.16, .24, .38) * wide * .8 * smoothstep(.02, .3, q.y);
        float hot = exp(-strike * 3.8) * 1.5, cloak = 1. - body * .4; vec2 m = mix(a, b, .42), n = mix(a, b, .7);
        float l = arc(p, a, b, 2.4, 1.5, tip, 0., px) + .5 * arc(p, m, m + (b - a) * vec2(.2, 0) - vec2(0, .24), 1., .4, clamp(strike / .1 - .5, 0., 1.), 3., px) + .45 * arc(p, n, n + (b - a) * vec2(.3, 0) + vec2(0, .2), 1., .4, clamp(strike / .1 - .8, 0., 1.), 7., px) + .5 * arc(p, a, a + vec2(-.3 * min(aspect, 1.3), .1), 1.1, .4, tip, 11., px);
        c = mix(c, cloud, body * .8) + vec3(.86, .93, 1.) * l * hot * cloak * 1.5;
      } else c = mix(c, cloud, body * .8);
    }
    o = vec4(grade(c) + grain(gl_FragCoord.xy) * .012, 1); }`);
  // The clouds are worked out once, into a tile that repeats. Each frame only reads it.
  const vapour = make(`out vec2 q; void main() { q = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(q * 2. - 1., 0, 1); }`,
    `in vec2 q; out vec4 o; float spot(vec2 i, float f) { return grain(mod(i, f) + f * .37) + .5; }
    float puff(vec2 p, float f) { vec2 i = floor(p * f), a = fract(p * f); a = a * a * a * (a * (a * 6. - 15.) + 10.); return mix(mix(spot(i, f), spot(i + vec2(1, 0), f), a.x), mix(spot(i + vec2(0, 1), f), spot(i + 1., f), a.x), a.y); }
    float heap(vec2 p) { float v = 0., k = .5, f = 4.; for (int n = 0; n < 6; n++) { float b = puff(p, f); v += k * (n < 1 ? b : 1. - abs(b * 2. - 1.)); k *= .52; f *= 2.; } return v; }
    void main() { vec2 w = vec2(puff(q, 4.), puff(q + .5, 4.)) * .12; o = vec4(vec3(heap(q + w)), 1); }`);
  // Sun shadow, open sky and valley depth for every place on the ground. This only runs when the ground changes.
  const relief = make(`out vec2 q; void main() { q = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(q * 2. - 1., 0, 1); }`,
    `in vec2 q; out vec4 o; uniform sampler2D ground; float h(vec2 u) { return textureLod(ground, u, 0.).r; }
    void main() { vec2 size = ${CELL} * vec2(${W}., ${H}.); vec3 sun = ${SUN}; float here = h(q), lit = 1., rise = sun.y / length(sun.xz), open = 0., mean = 0.; vec2 to = normalize(sun.xz) / size;
      for (int i = 1; i < 34; i++) { float t = float(i) * .11, over = h(q + to * t) - here - .02 - rise * t; lit = min(lit, 1. - over * 5. / (t + .25)); }
      for (int i = 0; i < 12; i++) { float a = float(i) * .5236; vec2 way = vec2(cos(a), sin(a)) / size; float top = 0.; for (int j = 1; j < 5; j++) { float t = float(j * j) * .1, up = h(q + way * t) - here; top = max(top, up / t); mean += up; } open += 1. / sqrt(1. + top * top); }
      o = vec4(clamp(lit, 0., 1.), open / 12., clamp(mean / 48. * .9 + .3, 0., 1.), 1); }`);
  const hills = make(`layout(location = 0) in vec2 a; uniform sampler2D ground; uniform float age; out vec3 p; void main() { vec2 at = a * ${CELL} + vec2(${LEFT}., ${BACK}.); p = vec3(at.x, texelFetch(ground, ivec2(a), 0).r * grown(at, age), at.y); gl_Position = project(p); }`,
    `in vec3 p; uniform sampler2D ground, trail, relief, clouds; uniform float strike, age, time; out vec4 o;
    float h(vec2 u) { return texture(ground, u).r; }
    void main() { vec2 u = (p.xz - vec2(${LEFT}., ${BACK}.)) / ${CELL} / vec2(${W}., ${H}.) + .5 / vec2(${W}., ${H}.), e = 1.1 / vec2(${W}., ${H}.);
    vec2 slope = vec2(h(u - vec2(e.x, 0)) - h(u + vec2(e.x, 0)), h(u - vec2(0, e.y)) - h(u + vec2(0, e.y))); vec3 n = normalize(vec3(slope.x, ${CELL} * 2.2, slope.y));
    vec3 v = normalize(eye - p), to = lamp + vec3(0, .55, 0) - p; float far = length(eye - p), near = length(to), light = day(age); vec3 shade = texture(relief, u).rgb;
    // Rock is rough at two sizes. The roughness bends the light; it does not move the ground.
    float wall = smoothstep(.72, .5, n.y); vec2 side = vec2(p.x * abs(n.z) + p.z * abs(n.x), p.y) / max(.3, length(n.xz)) * .8, s1 = vec2(.004, 0); float steep = 1. - n.y;
    #define ROCK(f, d) mix(texture(clouds, p.xz * f + d).r, texture(clouds, side * f + d + .37).r, wall)
    float a0 = ROCK(.3, 0.), b0 = ROCK(1.25, 0.); vec2 rough = vec2(a0 - ROCK(.3, s1), a0 - ROCK(.3, s1.yx)) * 9. + vec2(b0 - ROCK(1.25, s1), b0 - ROCK(1.25, s1.yx)) * 6.;
    vec3 m = normalize(n + vec3(rough.x, 0, rough.y) * (.35 + steep));
    float snow = smoothstep(-.1, .22, p.y - 1.25 + (a0 - .5) * 1.3 + (b0 - .5) * .7 + (n.y - .6) * 1.7), wood = smoothstep(.75, .3, p.y + (a0 - .5) * .7) * smoothstep(.45, .8, n.y);
    vec3 stuff = mix(mix(vec3(.15, .165, .19), vec3(.27, .255, .25), b0), vec3(.045, .085, .082), wood * .85); stuff = mix(stuff, vec3(.82, .88, .95), snow);
    float sun = max(dot(m, ${SUN}), 0.) * smoothstep(.1, .9, shade.r), dome = shade.g * (.55 + .45 * m.y);
    vec3 c = stuff * (vec3(2.7, 1.9, 1.22) * sun + vec3(.2, .35, .58) * dome + vec3(.12, .1, .09) * max(-m.x, 0.) * shade.g) * light;
    float hit = strike < 0. ? 0. : smoothstep(.12, .19, strike) * exp(-max(strike - .19, 0.) * 2.6), run = smoothstep(${HIT + .4}, ${HIT + .8}, age) * (1. - smoothstep(${LAND}, ${LAND + 1.2}, age));
    c += (vec3(1., .61, .2) + stuff) * max(dot(m, to / near), 0.) * (.4 + run * .5 + hit * 2.6) / (.35 + near * near * 1.5);
    // The paths: a thin golden thread by day, bright while the code runs.
    float t = texture(trail, u).r, wide = textureLod(trail, u, 3.4).r, line = 1. - exp(-t * .3), thin = 1. - exp(-t * 1.6), halo = 1. - exp(-wide * .5);
    c += (vec3(1.25, .82, .34) * pow(max(line, 1e-4), 2.6) * mix(.55, 1.25, run) + vec3(.5, .25, .05) * halo * mix(.06, .24, run) + vec3(.6, .33, .1) * thin * thin * mix(.1, .32, run));
    if (strike >= 0. && strike < 1.6) c += vec3(.1, .16, .22) * exp(-strike * 5.2) * smoothstep(0., .06, strike) * max(dot(m, normalize(vec3(.35, .5, -.8))), 0.);
    // Air: far ground turns blue, and mist lies in the valleys and drifts.
    float drift = texture(clouds, p.xz * .07 + vec2(time * .006, p.y * .06)).r, low = shade.b * smoothstep(1.5, .1, p.y), warm = exp(-pow((p.x - 3.5) * .22, 2.)) * smoothstep(4., 14., far);
    float mist = 1. - exp(-pow(max(far - 4., 0.) * .082, 1.9)), bank = clamp(low * smoothstep(.36, .68, drift) * smoothstep(4., 10., far) * 1.6, 0., .78);
    vec3 air = mix(vec3(.24, .36, .5), vec3(.62, .54, .5), warm * .7) * light; c = mix(c, air, mist * .68); c = mix(c, air * 1.35, bank);
    // Before the finished ground arrives there is only the grid, drawn through the heights. Its edge is gold where rock replaces it.
    if (age < ${HIT + 1.4}) { float edge = passed(p.xz, age), hot = exp(-abs(edge) * 1.7), on = smoothstep(0., .3, age - length(p.xz - lamp.xz) * .02), join = smoothstep(${RAISE - .12}, ${RAISE + .2}, age);
      vec2 cell = p.xz / (aspect < 1. ? .3 : .2), wide = fwidth(cell), off = abs(fract(cell + .5) - .5), rows = smoothstep(wide * 1.5, wide * .4, off) * smoothstep(.8, .25, wide);
      float mark = smoothstep(2.2, 1., length(off / max(wide, 1e-4))) * smoothstep(.45, .15, max(wide.x, wide.y)), haze = exp(-far * .075);
      vec3 bare = vec3(.004, .009, .018) + (mix(vec3(.16, .36, .58), vec3(1.5, .92, .3), hot) * max(rows.x, rows.y) * join * (.5 + .35 * p.y + hot) + vec3(1., .74, .36) * mark * (1. - .7 * join)) * on * haze * (1. + hit * 3.5 * exp(-length(p.xz - lamp.xz) * .22));
      c = mix(bare, c + vec3(1., .6, .2) * hot * .16, smoothstep(0., .7, edge)); }
    // The nearest ground stays in shade, so the controls on it are easy to read.
    c *= mix(.42, 1., smoothstep(2.2, 5.2, far));
    o = vec4(grade(c) + grain(gl_FragCoord.xy) * .012, 1); }`);
  const walkers = make(`layout(location = 0) in vec3 a; uniform sampler2D ground; uniform float ratio, age; out float lit; void main() { vec2 u = (a.xy - vec2(${LEFT}., ${BACK}.)) / ${CELL} / vec2(${W}., ${H}.) + .5 / vec2(${W}., ${H}.); gl_Position = project(vec3(a.x, textureLod(ground, u, 0.).r + .025, a.y)); lit = min(1., a.z * 1.2) * smoothstep(20., 6., gl_Position.w) * smoothstep(0., 1., passed(a.xy, age)); gl_PointSize = clamp(ratio * 17. / gl_Position.w, 1., 7. * ratio); }`,
    `in float lit; out vec4 o; void main() { float d = length(gl_PointCoord - .5); o = vec4(vec3(1., .88, .58) * smoothstep(.5, .05, d) * lit * .8, 0); }`);
  const flame = make(`uniform float ratio, strike; out float hit; void main() { hit = strike < 0. ? 0. : smoothstep(.12, .19, strike) * exp(-max(strike - .19, 0.) * 3.); gl_Position = project(lamp + vec3(0, .16, 0)); gl_PointSize = min(ratio * 1500. / gl_Position.w, 500. * ratio); }`,
    `in float hit; out vec4 o; void main() { float d = length(gl_PointCoord - .5) * 2.; float g = pow(max(1. - d, 0.), 3.2) * (.34 + hit * 1.3) + smoothstep(.055, .025, d) * 1.2; o = vec4(vec3(1., .77, .36) * g, 0); }`);

  // The bolt from the clouds to the light. It leaves the sky white, meets the light and turns yellow, then throws short arcs over the ground.
  const bolt = make(`uniform vec2 origin; out vec2 p; void main() { vec2 a, b; bool tall = aspect < 1.; a = tall ? vec2(-.6 * aspect, .5) : vec2(.1 * aspect, .74); b = tall ? vec2(.66 * aspect, .37) : vec2(.76 * aspect, .56);
    vec2 top = mix(a, b, .45), low = min(top, origin) - vec2(1.15, .6), high = vec2(max(top.x, origin.x) + 1.15, 1.02); p = mix(low, high, vec2(gl_VertexID & 1, gl_VertexID >> 1)); gl_Position = vec4(p.x / aspect, p.y, 0, 1); }`,
    `in vec2 p; out vec4 o; uniform vec2 origin; uniform float strike, seed, time; uniform sampler2D clouds, letters;
    ${ARC}
    void main() { vec2 a, b; storm(a, b); vec2 top = mix(a, b, .45), way = origin - top; float px = 2. * fwidth(p.y), t = clamp(dot(p - top, way) / dot(way, way), 0., 1.);
      float tip = clamp((strike - .07) / .1, 0., 1.), fade = exp(-max(strike - .17, 0.) * 3.3), stay = 1. - smoothstep(1., 1.8, strike), l = arc(p, top, origin, 3., 1.6, tip, 5., px);
      vec2 m = mix(top, origin, .38), n = mix(top, origin, .62); l += .45 * arc(p, m, m + vec2(-.24, -.2), 1.2, .5, clamp((strike - .11) / .06, 0., 1.), 2., px) + .4 * arc(p, n, n + vec2(.22, -.15), 1.2, .5, clamp((strike - .13) / .06, 0., 1.), 9., px);
      vec3 c = mix(vec3(.86, .93, 1.), vec3(1., .76, .26), clamp(smoothstep(.3, .95, t) + smoothstep(.15, .4, strike), 0., 1.)) * l * 1.7;
      float reach = clamp((strike - .16) / .16, 0., 1.), k = min(1., aspect * .9 + .3), g = 0.;
      if (reach > 0. && strike < 1.6) { g += arc(p, origin, origin + vec2(-.5, -.12) * k, 1.8, .8, reach, 1., px) + arc(p, origin, origin + vec2(.52, .02) * k, 1.8, .8, reach, 4., px) + arc(p, origin, origin + vec2(-.3, .13) * k, 1.4, .6, reach, 8., px) + arc(p, origin, origin + vec2(.24, -.3) * k, 1.8, .8, reach, 6., px) + arc(p, origin, origin + vec2(-.2, -.32) * k, 1.4, .6, reach, 12., px); }
      c = (c + vec3(1., .74, .22) * g * 1.15) * fade * step(strike, 1.6);
      // The column: a white core with ice-blue light streaming down its sides. It widens into the cloud above, and turns to gold where it meets the ground.
      float drop = mix(1.1, origin.y, clamp((strike - .1) / .07, 0., 1.)), wide = max(.003, .062 * min(1., aspect * .6 + .22) * smoothstep(.1, .19, strike) * mix(1., .62, smoothstep(.25, .7, strike)) * (.25 + .75 * stay)), x = p.x - origin.x, sill = top.y + .06, flare = 1. + 1.5 * pow(smoothstep(-.3, .04, p.y - sill), 2.), dx = abs(x) / wide / flare, on = step(.1, strike) * smoothstep(drop - .03, drop + .02, p.y) * stay * mix(1., .5, smoothstep(.2, .6, strike)) * (1. - .97 * smoothstep(-.06, .15, p.y - sill));
      if (on > 0. && dx < 14.) {
        float low = smoothstep(.42, .0, p.y - origin.y), lane = x / wide / flare, flow = .55 + .9 * texture(clouds, vec2(x * 2.4, p.y * .22 + strike * 2.6)).r;
        float thread = textureLod(clouds, vec2(lane * .16 + .3, p.y * .07 + strike * 1.5), 0.).r, fine = textureLod(clouds, vec2(lane * .43 + .1, p.y * .05 + strike * 2.3), 0.).r;
        vec3 hue = mix(vec3(.34, .66, 1.), vec3(1., .7, .22), low);
        float core = abs(x) / wide; c += on * (vec3(1.) * exp(-core * core * 2.8) * flow * 1.9 * (1. - smoothstep(-.2, .06, p.y - sill)) + hue * (exp(-dx * .62) * smoothstep(.25, .85, thread * .6 + fine * .55) * 1.7 + exp(-dx * .27) * .17));
      }
      // Dust, thrown out low over the ground and lit by the landing.
      float since = strike - .17;
      if (since > 0.) { vec2 f = (p - origin) * vec2(1., 2.7); float ring = length(f), far = 1.05 * (1. - exp(-since * 3.4)), puff = texture(clouds, vec2(atan(f.y, f.x) * .4775, ring * .55 - far * .5)).r;
        c += mix(vec3(1., .72, .36), vec3(.42, .36, .34), clamp(since * 1.6, 0., 1.)) * smoothstep(.34, .8, puff) * exp(-pow((ring - far) / (.09 + since * .3), 2.)) * exp(-since * 2.7) * .95; }
      vec2 rim = smoothstep(vec2(1.15), vec2(.95), abs(p - vec2(origin.x, p.y))); o = vec4(c * rim.x, 0); }`);
  // Lines of code that run along the paths. Each character lies along its path, and hills in front hide it.
  const signs = make(`layout(location = 0) in vec4 spot; layout(location = 1) in vec4 kind; uniform vec2 screen; out vec2 q; out float glow; flat out float code;
    void main() { q = vec2(gl_VertexID & 1, gl_VertexID >> 1); vec2 c = (q - .5) * kind.y * vec2(1., 1.); float a = cos(spot.w), b = sin(spot.w); c = vec2(c.x * a - c.y * b, c.x * b + c.y * a) + spot.xy; float w = spot.z - .3;
      gl_Position = vec4(c.x / screen.x * 2. - 1., 1. - c.y / screen.y * 2., 1.004 - .2 / w, 1); code = kind.x; glow = kind.z; }`,
    `in vec2 q; in float glow; flat in float code; uniform sampler2D letters; out vec4 o;
    void main() { vec2 cell = vec2(mod(code, 16.), floor(code / 16.)); float a = texture(letters, (cell + q) / vec2(16., 6.)).a, soft = textureLod(letters, (cell + q) / vec2(16., 6.), 3.).a; o = vec4(vec3(1., .8, .4) * (a * 1.25 + soft * .35) * glow, a * glow * .55); }`);
  // The arrival. Each value stands at its own place on the ground, then its digits lift off and land in the name. Golden points fill the rest of the letters.
  const glyphs = make(`layout(location = 0) in vec4 way; layout(location = 1) in vec4 kind; layout(location = 2) in vec3 when;
    uniform sampler2D ground; uniform vec2 screen; uniform float age, ratio; out float lit, code, tone, turn;
    void main() { vec2 u = (way.xy - vec2(${LEFT}., ${BACK}.)) / ${CELL} / vec2(${W}., ${H}.) + .5 / vec2(${W}., ${H}.); vec4 at = project(vec3(way.x, textureLod(ground, u, 0.).r * grown(way.xy, age) + .05, way.y));
    float b = clamp((age - ${RISE} - when.y) / .72, 0., 1.), size = clamp(74. / at.w, 9., 17.), spark = step(2.5, kind.y); b = b < .5 ? 4. * b * b * b : 1. - pow(2. - 2. * b, 3.) / 2.;
    vec2 from = vec2(at.x / at.w + 1., 1. - at.y / at.w) / 2. * screen + vec2(kind.z * size * .62, -size * .7), side = way.zw - from, p = mix(from, way.zw, b) + vec2(-side.y, side.x) * sin(b * 3.1416) * when.z;
    // On the ground a value is hidden by the hills in front of it. In the air nothing hides it.
    gl_Position = vec4(p.x / screen.x * 2. - 1., 1. - p.y / screen.y * 2., b > 0. ? -1. : 1.004 - .2 / max(at.w - .3, .1), 1); gl_PointSize = mix(mix(size, 3., spark), kind.w, b) * ratio * 1.25;
    float wait = smoothstep(0., .22, age - distance(way.xy, lamp.xz) * .02 - when.x) * (1. - smoothstep(0., .6, passed(way.xy, age))) * (1. - spark);
    lit = max(wait, smoothstep(0., .12, b)) * (1. - smoothstep(${LAND + .12}, ${LAND + .36}, age)); code = kind.x; tone = kind.y; turn = 1. - b; }`,
    `in float lit, code, tone, turn; uniform sampler2D letters; out vec4 o;
    void main() { vec2 cell = vec2(mod(code, 16.), floor(code / 16.)); float a = (tone > 2.5 ? smoothstep(.5, .16, length(gl_PointCoord - .5)) : texture(letters, (cell + gl_PointCoord) / vec2(16., 6.)).a) * lit;
    vec3 c = tone < 2.5 ? vec3(1., .84, .52) : vec3(1., .71, .26); c = mix(vec3(1., .75, .32), c, turn); o = vec4(c * a, a * (tone > 2.5 ? .85 : 1.)); }`);

  const points = new Float32Array(W * H * 2), index = new Uint32Array((W - 1) * (H - 1) * 6); let c = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { points.set([i, j], (j * W + i) * 2); if (i < W - 1 && j < H - 1) { const k = j * W + i; index.set([k, k + 1, k + W, k + 1, k + W + 1, k + W], c); c += 6; } }
  const mesh = gl.createVertexArray(); gl.bindVertexArray(mesh); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  const crowd = gl.createVertexArray(), crowdData = gl.createBuffer(); gl.bindVertexArray(crowd); gl.bindBuffer(gl.ARRAY_BUFFER, crowdData); gl.bufferData(gl.ARRAY_BUFFER, dots.byteLength, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const empty = gl.createVertexArray();
  const sheet = (unit, w, h, small) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, small ? 6 : 1, gl.R16F, w, h); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); };
  sheet(0, W, H, false); sheet(1, TW, TH, true);

  const cast = gl.createTexture(), castFrame = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, cast); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, TW, TH);
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
  gl.bindFramebuffer(gl.FRAMEBUFFER, castFrame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cast, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const shadows = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, castFrame); gl.viewport(0, 0, TW, TH); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(empty); gl.useProgram(relief.made); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); };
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
  const title = land.querySelector('h1');
  let burst = -1, letters = 0;

  // The text is the source of the three functions that run this landscape.
  const source = [solve, walk, shape].flatMap(part => String(part).split('\n')).flatMap(line => line.split(/(?<=;) /)).map(line => line.trim()).filter(line => line.length > 14 && !line.startsWith('//'));
  const root = document.documentElement, intro = land.querySelector('.me p'), words = intro.textContent;
  const ROADS = phone ? 7 : 14, LONG = phone ? 30 : 44, STEPS = 150, signData = new Float32Array(ROADS * LONG * 8), convoy = gl.createVertexArray(), convoyData = gl.createBuffer(); let shown = 0, tracing = 0;
  gl.bindVertexArray(convoy); gl.bindBuffer(gl.ARRAY_BUFFER, convoyData); gl.bufferData(gl.ARRAY_BUFFER, signData.byteLength, gl.DYNAMIC_DRAW); for (const n of [0, 1]) { gl.enableVertexAttribArray(n); gl.vertexAttribPointer(n, 4, gl.FLOAT, false, 32, n * 16); gl.vertexAttribDivisor(n, 1); }
  const roads = Array.from({ length: ROADS }, (_, n) => ({ n, way: new Float32Array(STEPS * 2), aim: new Float32Array(STEPS * 2), size: 0, head: 0, wait: n * .35, text: '', right: true, x: 0, z: 0 }));
  const px = new Float32Array(STEPS), py = new Float32Array(STEPS), pw = new Float32Array(STEPS), run = new Float32Array(STEPS);
  // Follow the solved route from a road's start to the light, exactly as a walker would.
  function trace(road, sudden) {
    let x = road.x, z = road.z, n = 0;
    for (; n < STEPS; n++) {
      road.aim[n * 2] = x; road.aim[n * 2 + 1] = z; if (Math.hypot(x - light.x, z - light.z) < .16) { n++; break; }
      const i = clamp((x - LEFT) / CELL | 0, 0, W - 2), j = clamp((z - BACK) / CELL | 0, 0, H - 2), a = (x - LEFT) / CELL - i, b = (z - BACK) / CELL - j, k = (j * W + i) * 2, l = k + W * 2;
      const gx = (flow[k] * (1 - a) + flow[k + 2] * a) * (1 - b) + (flow[l] * (1 - a) + flow[l + 2] * a) * b, gz = (flow[k + 1] * (1 - a) + flow[k + 3] * a) * (1 - b) + (flow[l + 1] * (1 - a) + flow[l + 3] * a) * b, size = Math.sqrt(gx * gx + gz * gz) || 1;
      x = clamp(x + gx / size * .075, LEFT + .2, -LEFT - .3); z = clamp(z + gz / size * .075, BACK + .2, BACK + H * CELL - .3);
    }
    for (let m = n; m < STEPS; m++) { road.aim[m * 2] = x; road.aim[m * 2 + 1] = z; }
    // Round the corners of the grid, then either take the new way at once or lean towards it.
    for (let go = 0; go < 3; go++) for (let m = 1; m < n - 1; m++) for (const c of [0, 1]) road.aim[m * 2 + c] = (road.aim[m * 2 - 2 + c] + road.aim[m * 2 + c] * 2 + road.aim[m * 2 + 2 + c]) / 4;
    road.size = n; if (sudden) road.way.set(road.aim);
    // Where two routes join, only one line of code goes on.
    road.stop = n; if (burst < 0) for (const other of roads) if (other.n < road.n && other.text) for (let m = 0; m < road.stop; m += 3) for (let o = 0; o < other.size; o += 4) if (Math.abs(road.aim[m * 2] - other.aim[o * 2]) < .34 && Math.abs(road.aim[m * 2 + 1] - other.aim[o * 2 + 1]) < .34) { road.stop = m; break; }
  }
  // Start a line of code on a new road that the visitor can see.
  function depart(road, see, wait = 0) {
    for (let go = 0; go < 14; go++) {
      const angle = (road.n + Math.random() * .8) / ROADS * 6.2832, far = 2.2 + Math.random() * 4.2; road.x = clamp(light.x + Math.cos(angle) * far * 1.25, LEFT + .4, -LEFT - .5); road.z = clamp(light.z + Math.sin(angle) * far * .8, BACK + .6, 3.2);
      const [u, v] = flat(road.x, at(height, road.x, road.z), road.z, see); if (u < -60 || u > cw + 60 || v < ch * .3 || v > ch * 1.02 || at(height, road.x, road.z) > 1.1) continue;
      trace(road, true); if (burst >= 0 || road.stop > 45) break;
    }
    const a = flat(road.x, 0, road.z, see), b = flat(light.x, 0, light.z, see); road.right = b[0] >= a[0];
    let text = ''; while (text.length < LONG * .55) text += (text ? ' ' : '') + source[Math.random() * source.length | 0]; const cut = text.lastIndexOf(' ', LONG); road.text = text.slice(0, text.length > LONG ? cut > 12 ? cut : LONG : text.length); road.head = 0; road.wait = wait;
  }
  function convoys(dt, see) {
    // During the arrival the code hurries in; afterwards it strolls. One road per frame looks for a better way.
    const rush = burst >= 0 && burst < LAND, open = burst < 0 ? 1 : clamp((burst - HIT - .45) / .3, 0, 1), glow = burst < 0 ? .72 : open * (rush ? 1.6 : .72 + .88 * Math.max(0, 1 - (burst - LAND))); shown = 0; if (!open) return;
    if (!rush && stage === 0) trace(roads[tracing = (tracing + 1) % ROADS]);
    for (const road of roads) {
      if (burst < 0 && road.n >= ROADS * .6) continue; if (road.wait > 0) { road.wait -= dt; continue; } if (!road.text) { depart(road, see); }
      const { way, aim, size, text, right } = road, lean = 1 - Math.exp(-dt * 3); let total = 0;
      for (let n = 0; n < size; n++) {
        const x = way[n * 2] += (aim[n * 2] - way[n * 2]) * lean, z = way[n * 2 + 1] += (aim[n * 2 + 1] - way[n * 2 + 1]) * lean, a = x - see.eye[0], b = at(height, x, z) + .07 - see.eye[1], q = z - see.eye[2];
        const u = see.c0 * a + see.s0 * q, v = see.c0 * q - see.s0 * a, w = -(see.s1 * b + see.c1 * v); px[n] = (u * see.lens[2] / (cw / ch) / w + 1) / 2 * cw; py[n] = (1 - (see.c1 * b - see.s1 * v) * see.lens[2] / w) / 2 * ch; pw[n] = w;
        if (n) total += Math.hypot(px[n] - px[n - 1], py[n] - py[n - 1]); run[n] = total;
      }
      if (!rush && road.stop < size) total = run[Math.max(1, road.stop)];
      road.head += dt * (rush ? Math.max(430, total * .95) : 34 + road.n % 4 * 7);
      let spot = road.head, n = size - 1, some = false;
      for (let m = 0; m < text.length && spot > 0; m++) {
        while (n > 1 && run[n - 1] > spot) n--;
        const big = clamp((phone ? 92 : 128) / pw[n], phone ? 9 : 10, 24) * (rush ? 1.3 : 1);
        if (spot < total) {
          some = true; const letter = text.charCodeAt(right ? text.length - 1 - m : m) - 32, part = clamp((spot - run[n - 1]) / (run[n] - run[n - 1] || 1), 0, 1), x = px[n - 1] + (px[n] - px[n - 1]) * part, y = py[n - 1] + (py[n] - py[n - 1]) * part, i = Math.max(0, n - 5), j = Math.min(size - 1, n + 4);
          if (letter > 0 && letter < 95) { const o = shown++ * 8; signData[o] = x; signData[o + 1] = y - big * .42; signData[o + 2] = pw[n]; signData[o + 3] = Math.atan2((py[j] - py[i]) * (right ? 1 : -1), (px[j] - px[i]) * (right ? 1 : -1)); signData[o + 4] = letter; signData[o + 5] = big; signData[o + 6] = glow * Math.min(1, spot / 40, (total - spot) / (rush ? 30 : 110), (text.length - m) / 3) * clamp(1.7 - pw[n] * .07, .4, 1); }
        }
        spot -= big * .62;
      }
      if (!some && road.head > total) depart(road, see, rush ? .04 : Math.random() * 1.6);
    }
  }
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
    page.width = w; page.height = h; pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`; pen.textBaseline = 'alphabetic';
    if ('letterSpacing' in pen) pen.letterSpacing = style.letterSpacing;
    const text = pen.measureText(title.textContent), spots = []; pen.scale(w / text.width, 1);
    pen.fillText(title.textContent, 0, (h + text.fontBoundingBoxAscent - text.fontBoundingBoxDescent) / 2);
    const ink = pen.getImageData(0, 0, w, h).data;
    for (let y = step / 2; y < h; y += step) for (let x = step / 2; x < w; x += step) if (ink[((y | 0) * w + (x | 0)) * 4 + 3] > 110) spots.push([name.left - box.left + x + (Math.random() - .5) * step * .7, name.top - box.top + y + (Math.random() - .5) * step * .7]);
    for (let n = spots.length - 1; n > 0; n--) { const m = Math.random() * (n + 1) | 0; [spots[n], spots[m]] = [spots[m], spots[n]]; }

    // Take values from grid points that the visitor can see, each with room to be read.
    const see = view(), small = cw < 700, gap = small ? 3 : 2, most = Math.min(spots.length, small ? 480 : 820), taken = [], data = []; let next = 0;
    for (let go = 0; next + 4 <= most && go < 6000; go++) {
      const i = Math.floor(Math.random() * W / gap) * gap, j = Math.floor(Math.random() * H / gap) * gap, x = LEFT + i * CELL, z = BACK + j * CELL, [u, v] = flat(x, 0, z, see);
      if (z > 4.5 || u < 8 || u > cw - 48 || v < 0 || v > ch - 8 || taken.some(([a, b]) => Math.abs(a - u) < 46 && Math.abs(b - v) < 15)) continue;
      taken.push([u, v]); const wait = Math.random() * .1, value = goal[j * W + i].toFixed(2);
      for (let c = 0; c < value.length; c++) { const [ex, ey] = spots[next++]; data.push(x, z, ex, ey, value.charCodeAt(c) - 32, 0, c + .5, Math.max(5, step * 1.7), wait, Math.random() * .3, (Math.random() - .5) * .5); }
    }
    // Golden points, each lifted from a walker's place on the ground, fill the rest of every letter.
    for (const [ex, ey] of spots.slice(next)) {
      let n = 0; for (let go = 0; go < 8; go++) { n = (Math.random() * count | 0) * 3; const [u, v] = flat(dots[n], at(height, dots[n], dots[n + 1]), dots[n + 1], see); if (u > 0 && u < cw && v > 0 && v < ch) break; }
      data.push(dots[n], dots[n + 1], ex, ey, 0, 3, 0, step * 1.75, 0, Math.random() * .34, (Math.random() - .5) * .6);
    }
    letters = data.length / 11; gl.bindBuffer(gl.ARRAY_BUFFER, flightData); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); burst = 0;
    for (const road of roads) depart(road, see, road.n % 5 * .07);
  }
  // The drawing loop starts and ends the arrival, so a late timer can never leave the words unseen.
  let waiting = -1, calmed = 0;
  const entering = () => burst >= 0 || waiting >= 0;
  // The clip only plays when it has arrived in time. Without it, the bolt and the column of light tell the same story.
  let ours = false;
  const call = () => { ours = !navigator.connection?.saveData; if (!ours) return; if (!giant.src) giant.src = 'assets/arrival/stormwright.mp4'; giant.play().then(() => { if (burst < ENTER) { giant.pause(); giant.currentTime = 0; } }).catch(() => { ours = false; }); };
  const dismiss = () => { ours = false; giant.hidden = true; giant.pause(); };
  function appear(x, y) {
    const time = burst - ENTER; if (!ours || time < 0) return;
    if (giant.hidden && giant.readyState < 3 || time > giant.duration - .04) return dismiss();
    // The staff ends in the middle of the picture, 93.5% of the way down.
    const wide = Math.min(y / .935 * 848 / 480, cw * 2.1), high = wide * 480 / 848;
    giant.style.width = `${wide.toFixed(1)}px`; giant.style.transform = `translate(${(x - wide / 2).toFixed(1)}px,${(y - high * .935).toFixed(1)}px)`;
    if (giant.hidden) { giant.hidden = false; giant.play().catch(dismiss); }
    if (!giant.seeking && Math.abs(giant.currentTime - time) > .12) giant.currentTime = time;
  }
  const settle = () => { burst = waiting = -1; dismiss(); dispatchEvent(new Event('arrived')); root.classList.remove('arrive', 'landed', 'ready'); intro.textContent = words; };
  const arriving = replay => {
    if (calm.matches || paused || scrollY > innerHeight / 2 || location.hash && !replay || !replay && !root.classList.contains('arrive')) return settle();
    burst = -1; waiting = calmed = 0; dismiss(); call(); root.classList.remove('landed'); root.classList.add('arrive'); if (replay) root.classList.add('ready');
  };
  const advance = passed => {
    if (waiting >= 0) {
      // A few plain frames first: the font, the shaders and the page settle before anything has to move.
      waiting += passed; if (++calmed < 6 && waiting < .3) return;
      if (waiting < .6 && !document.fonts.check('560 64px Albert')) return;
      if (waiting < 1.2 && ours && giant.readyState < 4) return;
      waiting = -1; try { arrival(); } catch (error) { settle(); console.error(error); }
    } else if (burst >= 0) {
      burst += Math.min(passed, .05);
      if (burst > LAND && !root.classList.contains('landed')) { root.classList.remove('arrive'); root.classList.add('landed'); }
      if (burst > LAND + 1.9) settle();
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
  shape(seed, goal); height.set(goal); for (let n = 0; n < COUNT; n++) born(n, true); route(); ridge(3);

  const view = () => {
    const tall = ch > cw, ease = 1 - Math.pow(1 - arrive, 4);
    // The landing shakes the ground once, and the shake dies away in a third of a second.
    const after = burst - HIT, jolt = after > 0 && after < .8 ? Math.exp(-after * 8) * .075 : 0, shakeX = Math.sin(after * 41 + 1) * jolt * .6, shakeY = Math.sin(after * 53) * jolt;
    const lens = [lean.x * .03, (tall ? .12 : .145) + (1 - ease) * .09, tall ? 1.75 : 1.8, 0]; return { lens, c0: Math.cos(lens[0]), s0: Math.sin(lens[0]), c1: Math.cos(lens[1]), s1: Math.sin(lens[1]), eye: [shakeX + lean.x * .5 + (tall ? 1.2 : 0), (tall ? 4.3 : 3.7) + (1 - ease) * 2.4 - lean.y * .15 + shakeY, 6.6 + (1 - ease) * 1.5] };
  };
  const flat = (x, y, z, { eye, lens }) => { const a = x - eye[0], b = y - eye[1], q = z - eye[2], u = Math.cos(lens[0]) * a + Math.sin(lens[0]) * q, v = Math.cos(lens[0]) * q - Math.sin(lens[0]) * a, w = -(Math.sin(lens[1]) * b + Math.cos(lens[1]) * v); return [(u * lens[2] / (cw / ch) / w + 1) / 2 * cw, (1 - (Math.cos(lens[1]) * b - Math.sin(lens[1]) * v) * lens[2] / w) / 2 * ch]; };

  function draw(whole = true) {
    const w = cw * ratio | 0, h = ch * ratio | 0, see = view();
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (fresh) { gl.activeTexture(gl.TEXTURE0); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RED, gl.FLOAT, height); shadows(); fresh = false; }
    // Trails change slowly, so every second frame is enough.
    if (whole || (turn ^= 1)) { gl.activeTexture(gl.TEXTURE1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TW, TH, gl.RED, gl.FLOAT, worn); gl.generateMipmap(gl.TEXTURE_2D); }
    gl.bindBuffer(gl.ARRAY_BUFFER, crowdData); gl.bufferSubData(gl.ARRAY_BUFFER, 0, dots, 0, count * 3);
    // The light rises with its ground.
    const swell = burst < 0 ? waiting < 0 ? 1 : 0 : 1 - Math.pow(1 - clamp((burst - RAISE) / .62, 0, 1), 3), ly = at(height, light.x, light.z) * swell; gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT);
    const use = ({ made, spot }) => { gl.useProgram(made); gl.uniform3fv(spot.eye, see.eye); gl.uniform4fv(spot.lens, see.lens); gl.uniform3f(spot.lamp, light.x, ly, light.z); gl.uniform1f(spot.aspect, cw / ch); gl.uniform1f(spot.time, clock); gl.uniform1f(spot.ratio, ratio); gl.uniform1f(spot.strike, burst < 0 ? -1 : burst - HIT + .17); gl.uniform1f(spot.seed, seed); gl.uniform1f(spot.age, burst < 0 ? waiting < 0 ? 9 : 0 : burst); };
    const [bx, by] = flat(light.x, ly + .16, light.z, see);
    const ox = (bx / cw * 2 - 1) * cw / ch, oy = 1 - by / ch * 2;
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.bindVertexArray(mesh); use(hills); gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_INT, 0);
    // The sky comes second, at the far end, so the card never paints sky that the hills hide.
    gl.depthFunc(gl.LEQUAL); gl.bindVertexArray(empty); use(heaven); gl.uniform2f(heaven.spot.origin, ox, oy); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(crowd); use(walkers); gl.drawArrays(gl.POINTS, 0, count);
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(empty); use(flame); gl.drawArrays(gl.POINTS, 0, 1);
    const late = burst - HIT, warm = letters === 1;
    if (shown || warm) { gl.enable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(convoy); gl.bindBuffer(gl.ARRAY_BUFFER, convoyData); gl.bufferSubData(gl.ARRAY_BUFFER, 0, signData, 0, Math.max(8, shown * 8)); use(signs); gl.uniform2f(signs.spot.screen, cw, ch); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shown || 1); gl.disable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE); }
    if (late > -.12 && late < 1.9 || warm) { gl.bindVertexArray(empty); use(bolt); gl.uniform2f(bolt.spot.origin, ox, oy); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    if (burst >= 0) { gl.enable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(flight); use(glyphs); const { spot } = glyphs; gl.uniform2f(spot.screen, cw, ch); gl.uniform1f(spot.age, burst); gl.drawArrays(gl.POINTS, 0, letters); }
    gl.depthMask(true); beacon.style.transform = `translate(${bx.toFixed(1)}px,${by.toFixed(1)}px)`; appear(bx, by);
  }

  // For a still picture, set each line of code part of the way along its road.
  const lay = () => { const see = view(); for (const road of roads) { depart(road, see); road.head = 150 + road.n * 37 % 160; } convoys(0, see); };
  // Without motion: work the answer out first, then show it as a still picture.
  function still() { light.x = light.tx; light.z = light.tz; height.set(goal); morph = 1; fresh = true; for (let round = 0; round < 9; round++) { route(); for (let n = 0; n < 34; n++) walk(.06); } lay(); draw(); }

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
    solve(); walk(dt); convoys(dt, view()); draw(false); wake();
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
  // The cue is a plain link. A click asks the browser for its own smooth scroll; a key press goes straight there. Nothing here moves the page itself.
  const cue = land.querySelector('.cue');
  let gone = false; const leave = () => { const now = scrollY > 24; if (now !== gone) cue.classList.toggle('gone', gone = now); };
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
  for (const kind of ['keydown', 'pointerdown', 'click', 'wheel', 'scroll', 'focusin']) addEventListener(kind, () => { if (entering()) settle(); }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (burst >= 0) settle(); });
  // Stop once less than a third of the landscape is left: by then the project scene needs the card.
  new IntersectionObserver(([entry]) => { near = entry.intersectionRatio > .33; if (near) back(); }, { threshold: [0, .33, .34] }).observe(land);
  addEventListener('resize', () => { measure(); if (entering()) settle(); if (paused || calm.matches) draw(); });
  const mode = () => { hold.hidden = calm.matches; if (calm.matches) { settle(); arrive = 1; still(); } else back(); };
  calm.addEventListener('change', mode); const open = () => {
    if (!ready()) return requestAnimationFrame(open); ridge(4);
    if (steps.contains('arrive') && (performance.now() < due + 260 || !document.documentElement.dataset.room && performance.now() < due + 900)) return requestAnimationFrame(open);
    // Draw every kind of thing once, unseen, so the card has prepared it all before the arrival.
    try { finish(); measure(); bake(); gl.bindBuffer(gl.ARRAY_BUFFER, flightData); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(11), gl.STATIC_DRAW); burst = 0; letters = 1; draw(); burst = -1; letters = 0; } catch (error) { canvas.hidden = true; plain(); beacon.hidden = tools.hidden = true; settle(); paused = true; return console.error(error); }
    root.classList.add('drawn'); beacon.hidden = tools.hidden = false; arriving(); mode();
  };
  open();
  canvas.addEventListener('webglcontextlost', () => { canvas.hidden = beacon.hidden = tools.hidden = true; root.classList.remove('drawn'); root.classList.add('still'); settle(); paused = true; });
}
const plain = () => { document.documentElement.classList.remove('arrive', 'drawn'); document.documentElement.classList.add('still'); };
if (!gl) plain();
else try { start(); } catch (error) { canvas.hidden = true; plain(); console.error(error); }
}
