// The room, the screen and the light. This file is also what the scene shows:
// it reads its own source and flies each character in as one piece of a picture.
const root = document.documentElement, canvas = document.querySelector('.scene')
const chapters = [...document.querySelectorAll('[data-shot]')]
const calm = matchMedia('(prefers-reduced-motion:reduce)')
const small = matchMedia('(orientation:portrait)')
const gl = canvas.getContext('webgl2', { antialias: true, alpha: false })

const ROOM = `#version 300 es
precision highp float;
uniform sampler2D from, to; uniform vec4 cam; uniform vec2 shift;
uniform float aspect, swap, light; in vec2 at; out vec4 paint;
vec3 glow(vec2 p, float lod) {
  vec2 uv = clamp(vec2(p.x / 3. + .5, .5 - p.y / 2.), .04, .96);
  return mix(textureLod(from, uv, lod), textureLod(to, uv, lod), swap).rgb;
}
void main() {
  // One ray for each pixel. It lands on the floor or on the back wall.
  vec3 ray = vec3((at.x - shift.x) * aspect / cam.w, (at.y - shift.y) / cam.w, -1);
  float a = cos(cam.y), b = sin(cam.y), c = cos(cam.x), d = sin(cam.x);
  mat3 tilt = mat3(1, 0, 0, 0, a, -b, 0, b, a), turn = mat3(c, 0, d, 0, 1, 0, -d, 0, c);
  vec3 eye = turn * (tilt * vec3(0, 0, cam.z)), dir = turn * (tilt * ray);
  float floorHit = (-1.28 - eye.y) / dir.y, wallHit = (-1.9 - eye.z) / dir.z;
  vec3 lit = vec3(.0);
  if (dir.y < 0. && floorHit > 0. && (floorHit < wallHit || wallHit < 0.)) {
    vec3 p = eye + dir * floorHit;
    float far = length(vec2(max(abs(p.x) - 1.2, 0.), p.z * .8));
    lit = glow(vec2(p.x, -.4), 7.) * .62 * exp(-far * .95);
  } else if (wallHit > 0.) {
    vec3 p = eye + dir * wallHit;
    vec2 out2 = max(abs(p.xy) - vec2(1.3, .8), 0.);
    lit = glow(p.xy * .8, 7.) * .34 * exp(-length(out2) * 1.05);
  }
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5);
  paint = vec4(vec3(.027, .031, .03) + lit * light + (grain - .5) * .012, 1);
}`

const PIECES = `#version 300 es
precision highp float;
layout(location = 0) in vec4 cell; layout(location = 1) in vec3 loose;
uniform vec4 cam, touch; uniform vec2 grid, shift;
uniform float aspect, land, swap, code, mirror;
out vec2 uv, glyph; out float text, next, fade; flat out float letter;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1), size = vec2(3, 2) / grid;
  vec2 home = (cell.xy + .5) * size - vec2(1.5, 1); home.y = -home.y;
  float luck = cell.w, wait = luck * .3 + cell.x / grid.x * .45;
  // First arrival: from the loose sheet of code to a place on the screen.
  float a = clamp(land * 1.75 - wait, 0., 1.); a = 1. - pow(1. - a, 3.);
  vec3 p = mix(loose, vec3(home, 0), a);
  p.y += sin(a * 3.1416) * (luck - .5) * .9;
  // Change of project: lift off as code, come back as the next picture.
  float b = clamp(swap * 1.75 - wait, 0., 1.), lift = sin(b * 3.1416);
  p += lift * vec3((luck - .5) * .5, sin(luck * 40.) * .22, .15 + luck * .9);
  float near = touch.z * smoothstep(.46, .1, distance(home, touch.xy));
  p.z += near * luck * .2;
  text = max(1. - smoothstep(.86, 1., a), smoothstep(.02, .3, lift));
  text = max(text, max(code, near)); next = step(.5, b);
  float grow = mix(2.4, 1.012, a);
  p.xy += (corner - .5) * size * grow * vec2(1, -1);
  if (mirror > .5) p.y = -2.56 - p.y;
  uv = (cell.xy + corner) / grid; glyph = corner; letter = cell.z;
  float x = cos(cam.x) * p.x + sin(cam.x) * p.z, z = cos(cam.x) * p.z - sin(cam.x) * p.x;
  float y = cos(cam.y) * p.y - sin(cam.y) * z;
  float w = cam.z - sin(cam.y) * p.y - cos(cam.y) * z;
  fade = smoothstep(.25, 1.5, w) * mix(.55, 1., a);
  if (mirror > .5) fade *= .34 * exp((p.y + 1.56) * 1.5);
  // Keep the loose code clear of the words on the first screen.
  vec2 seen = vec2(x * cam.w / aspect, y * cam.w) / max(w, .01) + shift;
  fade *= mix(max(smoothstep(-.45, .0, seen.x) * step(1., aspect), smoothstep(.12, .4, seen.y)) *
    (1. - smoothstep(.76, .86, seen.y)), 1., a);
  gl_Position = vec4(x * cam.w / aspect + shift.x * w, y * cam.w + shift.y * w, 0, w);
}`

const PAINT = `#version 300 es
precision highp float;
uniform sampler2D from, to, letters; uniform float mirror;
in vec2 uv, glyph; in float text, next, fade; flat in float letter; out vec4 paint;
void main() {
  float soft = mirror * 3.5;
  vec3 a = texture(from, uv, soft).rgb, b = texture(to, uv, soft).rgb;
  vec3 image = mix(a, b, next) * .94;
  vec2 slot = vec2(mod(letter, 16.), floor(letter / 16.));
  float ink = texture(letters, (slot + glyph) / vec2(16, 6)).r;
  vec3 tint = mix(image, vec3(.93, .95, .91), .5);
  float cover = mix(1., ink, smoothstep(.0, .6, text));
  paint = vec4(mix(image, tint, text), 1) * cover * fade;
}`

function program(vertex, fragment) {
  const made = gl.createProgram()
  for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const part = gl.createShader(kind)
    gl.shaderSource(part, text); gl.compileShader(part); gl.attachShader(made, part)
  }
  gl.linkProgram(made)
  return made
}
// Ask the card if it has finished, one frame at a time. Reading a result too early would freeze the page in the middle of a scroll.
const turn = () => new Promise(done => requestAnimationFrame(done))
const parallel = gl?.getExtension('KHR_parallel_shader_compile')
async function finished(made) {
  if (parallel) while (!gl.getProgramParameter(made, parallel.COMPLETION_STATUS_KHR)) await turn()
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(made))
  const names = {}
  for (let i = gl.getProgramParameter(made, gl.ACTIVE_UNIFORMS); i--;) {
    const { name } = gl.getActiveUniform(made, i); names[name] = gl.getUniformLocation(made, name)
  }
  return { made, names }
}

// A picture goes to the card in strips, one for each frame, and only while the page is at rest.
let moved = -1e9
const rest = async () => { do await turn(); while (performance.now() - moved < 140 && performance.now() - moved > 0 && patience()) }
let patience = () => true
async function hang(name, strips) {
  const file = await (await fetch(name)).blob(), plain = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }, whole = await createImageBitmap(file, plain), { width, height } = whole
  const made = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, made)
  gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(width, height))) + 1, gl.RGBA8, width, height)
  for (let n = 0; n < strips; n++) {
    const top = Math.round(height * n / strips), bottom = Math.round(height * (n + 1) / strips), strip = await createImageBitmap(whole, 0, top, width, bottom - top, plain)
    await rest(); await turn(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, made)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, top, gl.RGBA, gl.UNSIGNED_BYTE, strip); strip.close()
  }
  whole.close(); await rest(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, made); gl.generateMipmap(gl.TEXTURE_2D); settings(gl.CLAMP_TO_EDGE); return made
}

function texture(source, repeat = gl.CLAMP_TO_EDGE) {
  const made = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, made)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
  gl.generateMipmap(gl.TEXTURE_2D); settings(repeat); return made
}
function settings(repeat) {
  const sharp = gl.getExtension('EXT_texture_filter_anisotropic')
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeat)
  if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8)
}

// The printable characters, drawn once into a 16 by 6 sheet.
function letters() {
  const sheet = new OffscreenCanvas(1024, 512), pen = sheet.getContext('2d')
  pen.fillRect(0, 0, 1024, 512)
  pen.fillStyle = '#fff'; pen.textAlign = 'center'; pen.textBaseline = 'middle'
  pen.font = '600 74px ui-monospace, Menlo, Consolas, monospace'
  for (let i = 0; i < 95; i++)
    pen.fillText(String.fromCharCode(32 + i), i % 16 * 64 + 32, (i / 16 | 0) * 85.33 + 44)
  return texture(sheet)
}

// Lay the source out over the grid, then cut it into sheets that hang in the room.
function pieces(source, cols, rows, columns) {
  const lines = source.split('\n').filter(line => line.trim()), wide = cols / columns
  const cell = new Float32Array(cols * rows * 4), loose = new Float32Array(cols * rows * 3)
  const chance = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v) }
  for (let i = 0; i < cols * rows; i++) {
    const x = i % cols, y = i / cols | 0, column = x / wide | 0
    const code = (lines[(column * rows + y) % lines.length] || '').charCodeAt(x % wide)
    cell.set([x, y, code > 32 && code < 127 ? code - 32 : 0, chance(i)], i * 4)
    const tall = 13, sheet = (y / tall | 0) * columns + column, depth = chance(sheet + 5)
    loose.set([
      (x % wide - wide / 2) * 7.2 / cols + (chance(sheet + 1) - .5) * 4.6,
      (tall / 2 - y % tall) * 4.8 / rows + (chance(sheet + 9) - .5) * 2.6,
      -.6 + depth * 2.7,
    ], i * 3)
  }
  for (const [slot, data, width] of [[0, cell, 4], [1, loose, 3]]) {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(slot)
    gl.vertexAttribPointer(slot, width, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(slot, 1)
  }
}

// Camera marks for each chapter: turn, tilt, distance, then where the screen sits.
const MARKS = {
  wide: { open: [.5, .09, 3.95, .38, .28], right: [.36, .06, 3.85, .42, .05], left: [-.36, .06, 3.85, -.42, .05] },
  tall: { open: [.34, .1, 2.95, .06, .5], right: [.24, .07, 2.9, .02, .5], left: [-.24, .07, 2.9, -.02, .5] },
}

// On the home page the first screen has the graphics card to itself. The room loads when the arrival ends or the visitor moves on.
const quiet = () => new Promise(done => {
  if (!document.querySelector('.land') || location.hash || !root.classList.contains('arrive')) return done()
  addEventListener('scroll', () => { moved = performance.now() }, { passive: true })
  for (const kind of ['arrived', 'scroll']) addEventListener(kind, done, { once: true, passive: true })
  setTimeout(done, 8000)
})

async function start() {
  root.classList.add('live')
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView()
  // The shaders, the letters and one hidden first frame are prepared while the loading picture shows. land.js waits for this for a moment,
  // so the work never lands in the opening or in a scroll.
  const back = program('#version 300 es\nout vec2 at; void main() { at = vec2(gl_VertexID & 1,' +
    ' gl_VertexID >> 1) * 2. - 1.; gl_Position = vec4(at, 0, 1); }', ROOM)
  const front = program(PIECES, PAINT), room = await finished(back), wall = await finished(front)
  const source = await (await fetch('scene.js')).text(), phone = small.matches
  const cols = phone ? 84 : 156, rows = phone ? 42 : 78
  await rest(); const sheet = letters(); await rest()
  pieces(source, cols, rows, phone ? 1 : 2)
  const pictures = {}
  const later = []
  const load = async (name, full) => {
    // Someone who is already waiting gets the small file. The large one follows when the page is at rest, if the screen can show it.
    const large = !phone && innerWidth * Math.min(devicePixelRatio, 2) >= 1700, hurry = !patience() && !full
    if (large && hurry) later.push(name)
    const old = pictures[name], made = await hang(`assets/work/${name}${large && !hurry ? '-2000' : ''}.webp`, large && !hurry ? 16 : 8)
    pictures[name] = made; if (old) { if (to === old) to = made; if (from === old) from = made; gl.deleteTexture(old) }
    return made
  }
  const mark = index => {
    // A narrow window moves the camera back until the whole screen fits.
    const tall = small.matches, shape = innerWidth / innerHeight, set = tall ? MARKS.tall : MARKS.wide
    const [turn, tilt, far, x, y] = set[chapters[index].classList.contains('flipside') ? 'left' : 'right']
    if (!tall) return [turn, tilt, far * Math.max(1, 1.5 / shape, shape > 1.9 ? 1.25 : 1), x, y]
    // On a phone the screen takes the space between the menu and the words.
    const words = places[index].words
    const space = Math.max(innerHeight * .22, words - 76)
    const back = Math.max(far / shape, 2.35 * innerHeight / space)
    return [turn, tilt, back, x, 1 - (60 + space / 2) / innerHeight * 2]
  }
  let now = 0, shown = chapters[0].dataset.shot, from, to, land = 0, swap = 1, code = 0, size = ''
  let view = [-.5, .02, 2.5, 0, .1], last = 0, busy = 0, slow = 0, fast = 0, half = false, ratio = 1, seen = []
  // The scene has a pixel budget too: a very large or dense window gets a softer picture, not a slower one.
  const budget = () => { ratio = Math.min(devicePixelRatio, 2, Math.max(1, Math.sqrt(3e6 / (canvas.clientWidth * canvas.clientHeight || 1)))) }
  const touch = { x: 0, y: 0, px: 0, py: 0, on: 0, now: 0, tiltX: 0, tiltY: 0 }
  const inView = () => scrollY + innerHeight > reel.top + 1 && scrollY < reel.bottom
  // Just before it comes into view, the scene draws one frame, so the first scroll finds it ready.
  const nearView = () => scrollY + innerHeight * 1.2 > reel.top && scrollY < reel.bottom
  const wake = () => { if (!busy && nearView()) { last = performance.now(); busy = requestAnimationFrame(draw) } }

  // Every position on the page is measured once, and again when the page changes size. A scroll then only does sums.
  let places = [], reel = { top: 0, bottom: 0 }
  const survey = () => {
    const at = scrollY, box = document.querySelector('.reel').getBoundingClientRect(); reel = { top: box.top + at, bottom: box.bottom + at }
    places = chapters.map(chapter => { const { top, height } = chapter.getBoundingClientRect(), copy = chapter.querySelector('.copy'); return { top: top + at, height, words: copy.firstElementChild.offsetTop, copy } })
    budget()
  }
  // Which chapter is in front, and how clearly its words show.
  function follow() {
    const tall = innerHeight, at = scrollY; let best = 0
    places.forEach((place, i) => {
      const top = place.top - at, { height } = place, gone = -top - (height - tall)
      if (top < tall * .5) best = i
      const clear = top > 0 ? 1 - top / tall / .4 : i === 0 || gone > 0 ? 1 - Math.max(0, gone) / tall / .3 : 1
      const next = Math.max(0, Math.min(1, clear)).toFixed(2); if (next !== seen[i]) place.copy.style.opacity = seen[i] = next
    })
    now = best; wake()
  }

  const measure = () => {
    const width = canvas.clientWidth * ratio | 0, height = canvas.clientHeight * ratio | 0
    if (size !== width + 'x' + height) { canvas.width = width; canvas.height = height; size = width + 'x' + height }
    return [width, height]
  }
  function draw(time) {
    // A fast screen gets every frame only while it keeps up. After a run of late frames it gets every second one, which stays even.
    const gap = time - last; if (half && gap < 10 && gap > 0) { busy = requestAnimationFrame(draw); return }
    const step = Math.min(.05, gap / 1000); last = time
    if (gap < 10) fast++; slow = gap > (fast > 20 && !half ? 14 : 24) ? slow + 1 : Math.max(0, slow - .2)
    if (slow > 8) { slow = 0; if (fast > 20 && !half) half = true; else if (ratio > 1) ratio = Math.max(1, ratio * .8); else if (ratio > .75) ratio *= .85 }
    const [width, height] = measure()
    const still = calm.matches, want = chapters[now].dataset.shot
    if (still) land = 1; else if (to) land = Math.min(1, land + step / 2.6)
    if (swap < 1) swap = Math.min(1, swap + step / (still ? .3 : 1.5))
    else if (want !== shown && pictures[want] && land > .8) {
      from = to; to = pictures[want]; shown = want; swap = 0; root.dataset.shot = want
    }
    const goal = root.classList.contains('as-code') ? 1 : 0
    code += (goal - code) * (still ? 1 : 1 - Math.exp(-step * 7))
    const ease = still ? 1 : 1 - Math.exp(-step * (land < 1 ? 1.7 : 3.2)), aim = mark(now)
    let rest = 0
    view = view.map((v, i) => { const gap = aim[i] - v; rest += Math.abs(gap); return v + gap * ease })
    const drift = still ? 1 : 1 - Math.exp(-step * 9)
    for (const [k, target] of [['now', touch.on], ['x', touch.px], ['y', touch.py]]) {
      const gap = target - touch[k]; rest += Math.abs(gap); touch[k] += gap * drift
    }
    paint(width, height, still)
    busy = 0
    const moving = land < 1 || swap < 1 || rest > .002 || Math.abs(goal - code) > .002
    if (moving && !document.hidden && inView()) busy = requestAnimationFrame(draw)
  }

  const lens = () => [view[0] + touch.tiltX * .07, view[1] + touch.tiltY * .04, view[2], 2.1]
  function paint(width, height, still) {
    const cam = lens(), aspect = width / height, soft = t => t * t * (3 - 2 * t)
    gl.viewport(0, 0, width, height)
    for (const [i, pic] of [from || to, to, sheet].entries()) {
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, pic || sheet)
    }
    for (const { made, names } of [room, wall]) {
      gl.useProgram(made)
      gl.uniform1i(names.from, 0); gl.uniform1i(names.to, 1); gl.uniform1i(names.letters, 2)
      gl.uniform4fv(names.cam, cam); gl.uniform2f(names.shift, view[3], view[4])
      gl.uniform1f(names.aspect, aspect); gl.uniform1f(names.land, land)
    }
    gl.useProgram(room.made); gl.disable(gl.BLEND)
    gl.uniform1f(room.names.swap, soft(swap))
    gl.uniform1f(room.names.light, to ? soft(land) * (1 - code * .6) * (small.matches ? .6 : 1) : 0)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.useProgram(wall.made); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.uniform2f(wall.names.grid, cols, rows); gl.uniform1f(wall.names.code, code)
    gl.uniform1f(wall.names.swap, still ? 1 : swap)
    gl.uniform4f(wall.names.touch, touch.x, touch.y, still ? 0 : touch.now, 0)
    for (const side of [1, 0]) {
      gl.uniform1f(wall.names.mirror, side)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, cols * rows)
    }
  }

  // Under the pointer the picture turns back into the code that draws it.
  function point(event) {
    const x = event.clientX / innerWidth * 2 - 1, y = 1 - event.clientY / innerHeight * 2
    const [turn, tilt, far, zoom] = lens(), aspect = innerWidth / innerHeight
    const a = (x - view[3]) * aspect / zoom, b = (y - view[4]) / zoom
    const world = (px, py, pz) => {
      const ty = Math.cos(tilt) * py + Math.sin(tilt) * pz, tz = Math.cos(tilt) * pz - Math.sin(tilt) * py
      return [Math.cos(turn) * px - Math.sin(turn) * tz, ty, Math.cos(turn) * tz + Math.sin(turn) * px]
    }
    const eye = world(0, 0, far), dir = world(a, b, -1), t = -eye[2] / dir[2]
    touch.px = eye[0] + dir[0] * t; touch.py = eye[1] + dir[1] * t
    if (!touch.on && touch.now < .05) { touch.x = touch.px; touch.y = touch.py }
    touch.on = Math.abs(touch.px) < 1.7 && Math.abs(touch.py) < 1.2 ? 1 : 0
    if (event.pointerType === 'mouse') { touch.tiltX = x; touch.tiltY = -y }
    wake()
  }
  const leave = () => { touch.on = 0; wake() }

  addEventListener('scroll', () => { moved = performance.now(); follow() }, { passive: true })
  addEventListener('resize', () => { survey(); follow() })
  document.fonts.ready.then(() => { survey(); follow() })
  document.addEventListener('visibilitychange', wake)
  document.querySelector('.reel').addEventListener('pointermove', point)
  document.querySelector('.reel').addEventListener('pointerdown', point)
  document.querySelector('.reel').addEventListener('pointerleave', leave)
  addEventListener('pointercancel', leave)
  canvas.addEventListener('webglcontextlost', () => root.classList.remove('live'))
  // A keyboard user who tabs to a project brings that project to the front.
  for (const chapter of chapters) chapter.addEventListener('focusin', event => {
    if (event.target.matches(':focus-visible')) chapter.scrollIntoView({ behavior: 'instant' })
  })

  survey(); paint(...measure(), true); gl.flush(); root.dataset.room = 'ready'
  // The first picture comes in small pieces during the opening, in its small size. The others wait for the end of it.
  const over = quiet()
  patience = () => false
  to = await load(shown); root.dataset.shot = shown
  await over
  patience = () => true
  follow()
  for (const { dataset } of chapters) if (!pictures[dataset.shot]) { await load(dataset.shot); wake() }
  for (const name of later) { await load(name, true); wake() }
}

if (!gl) root.classList.remove('live')
else start().catch(error => { root.classList.remove('live'); console.error(error) })
