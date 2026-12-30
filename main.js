const root = document.documentElement;
const $ = selector => document.querySelector(selector);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const wide = matchMedia('(min-width:1000px)');
const smooth = () => calm.matches ? 'auto' : 'smooth';

// Night colours are remembered.
const theme = $('#theme');
function setDark(dark) {
  root.classList.toggle('dark', dark);
  theme.setAttribute('aria-pressed', String(dark));
}
setDark(root.classList.contains('dark'));
theme.hidden = false;
theme.addEventListener('click', event => {
  const dark = !root.classList.contains('dark');
  // The new colours spread out from the button. Keyboard presses change them at once.
  if (event.detail && !calm.matches && document.startViewTransition) {
    const { clientX: x, clientY: y } = event;
    const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.startViewTransition(() => setDark(dark)).ready.then(() => root.animate(
      { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] },
      { duration: 650, easing: 'cubic-bezier(.77,0,.175,1)', pseudoElement: '::view-transition-new(root)' },
    )).catch(() => {});
  } else setDark(dark);
  try { localStorage.setItem('rp-theme', dark ? 'dark' : 'light'); } catch {}
});

// The bus rides the route as far as the reader has come. It faces the way the reader moves.
const entries = $('.entries');
const line = $('.line');
const passed = line.querySelector('i');
const bus = line.querySelector('svg');
const stops = [...entries.querySelectorAll('article')];
const links = [...document.querySelectorAll('.bar nav a')];
let current, started = false, celebrated = false, grip = null, stretch = 1, size = 1, lastPace = 0;
let top0 = 0, length = 0, places = [], at = 0, frame = 0, lastTime = 0;
line.hidden = false;
root.classList.add('routed');

const range = () => Math.max(0, root.scrollHeight - innerHeight);
// On a phone the panel is above the route, so the ride starts when the first stop comes into view.
const from = () => Math.min(range(), Math.max(0, top0 - innerHeight * .4));
const along = () => {
  const rest = range() - from();
  return rest > 0 ? Math.max(0, Math.min(1, (scrollY - from()) / rest)) * length : 0;
};
function measure() {
  const base = entries.getBoundingClientRect().top + scrollY;
  const centres = stops.map(stop => stop.getBoundingClientRect().top + scrollY + 14);
  top0 = centres[0];
  length = centres.at(-1) - top0;
  places = centres.map(y => y - top0);
  line.style.top = top0 - base + 'px';
  line.style.height = length + 'px';
  placeMarker();
}
function draw() {
  // The translate property applies before the turn, so a turned bus still moves down the page.
  bus.style.translate = `0 ${at.toFixed(1)}px`;
  passed.style.transform = `scaleY(${length ? at / length : 0})`;
  let near = 0;
  stops.forEach((stop, i) => {
    const reached = at >= places[i] - 6;
    if (reached !== stop.classList.contains('passed')) {
      stop.classList.toggle('passed', reached);
      if (reached && started) arrive(stop);
    }
    if (reached) near = i;
  });
  const intro = scrollY < from();
  const contact = location.hash === '#contact' && (intro || scrollY < 1)
    && $('#contact').getBoundingClientRect().bottom > bar.offsetHeight;
  const section = contact ? 'contact' : intro ? 'skills' : stops[near].closest('section').id;
  if (section !== current) {
    current = section;
    links.forEach(a => a.hash === '#' + section ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
    placeMarker();
  }
  if (started && !celebrated && length && at > length - 1) {
    celebrated = true;
    [...stops].reverse().forEach((stop, i) => pulse(stop, i * 55));
  }
}
function tick(now) {
  const dt = Math.min((now - lastTime) / 1000, 1 / 30), gap = along() - at;
  lastTime = now;
  at = Math.abs(gap) < .4 ? along() : at + gap * (1 - Math.exp(-dt * 13));
  if (Math.abs(gap) > 3) bus.classList.toggle('back', gap < 0);
  // The bus stretches with speed, brakes as it slows and grows a little while it is held.
  const pace = Math.min(Math.abs(gap) / 260, 1), held = grip ? 1.18 : 1;
  stretch += ((1 + pace * .2) - stretch) * Math.min(1, dt * 14);
  size += (held - size) * Math.min(1, dt * 18);
  bus.style.scale = `${(size * (2 - stretch)).toFixed(3)} ${(size * stretch).toFixed(3)}`;
  bus.classList.toggle('braking', pace > .01 && pace < lastPace);
  lastPace = pace;
  draw();
  const still = at === along() && Math.abs(stretch - 1) < .004 && Math.abs(size - held) < .004;
  frame = still ? 0 : requestAnimationFrame(tick);
}
function follow() {
  if (calm.matches) { at = along(); draw(); return; }
  if (!frame) { lastTime = performance.now(); frame = requestAnimationFrame(tick); }
}
addEventListener('scroll', follow, { passive: true });
new ResizeObserver(() => { measure(); follow(); }).observe(entries);
addEventListener('resize', () => { measure(); follow(); });

// Links drive the bus to the first stop of a section.
function drive(section, behavior = smooth()) {
  const place = places[stops.findIndex(stop => section.contains(stop))];
  scrollTo({ top: from() + place / length * (range() - from()), behavior });
}
function visit(hash, behavior) {
  const target = hash.length > 1 && document.getElementById(hash.slice(1));
  if (!target) return false;
  const section = target.closest('.entries section');
  if (section) drive(target.matches('article') ? target : section, behavior);
  else scrollTo({ top: target.id !== 'about' && !wide.matches ? Math.max(0, target.getBoundingClientRect().top + scrollY - 80) : 0, behavior });
  // Contact and skills can already be in view, so they step forward to answer the press.
  if (started && behavior === 'smooth' && target.matches('.panel h2')) {
    const parts = target.id === 'contact' ? [target, ...document.querySelectorAll('.reach')] : [target, ...document.querySelectorAll('.panel dl > div')];
    parts.forEach((part, i) => move(part, [{ transform: 'none' }, { transform: 'translateX(14px)', offset: .35 }, { transform: 'none' }], 460, { delay: i * 50 }));
  }
  const heading = target.matches('h1,h2') ? target : target.querySelector('h1,h2,h3');
  if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  return true;
}
document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#"]');
  if (!link || !visit(link.hash, event.detail ? smooth() : 'auto')) return;
  event.preventDefault();
  history.replaceState(null, '', link.hash);
  follow();
});
addEventListener('hashchange', () => visit(location.hash, 'auto'));

// Dragging the bus moves through the page.
bus.addEventListener('pointerdown', event => {
  const start = top0 - from(), end = top0 + length - range();
  if (event.button || end - start < 40) return;
  event.preventDefault();
  bus.setPointerCapture(event.pointerId);
  grip = { id: event.pointerId, start, span: end - start, offset: event.clientY - (top0 + at - scrollY) };
  follow();
});
bus.addEventListener('pointermove', event => {
  if (grip?.id !== event.pointerId) return;
  const part = Math.max(0, Math.min(1, (event.clientY - grip.offset - grip.start) / grip.span));
  scrollTo(0, from() + part * (range() - from()));
});
for (const end of ['pointerup', 'pointercancel']) bus.addEventListener(end, () => { grip = null; follow(); });

// Pressing a skill marks the projects that use it.
const found = $('.found');
const hint = 'Press an underlined skill to see where it was used. Drag the bus to move through the page.';
found.textContent = hint;
const buttons = [...document.querySelectorAll('[data-skill]')].map(el => {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = el.textContent;
  button.setAttribute('aria-pressed', 'false');
  el.replaceWith(button);
  return button;
});
let flight = 0;
buttons.forEach(button => button.addEventListener('click', event => {
  const on = button.getAttribute('aria-pressed') !== 'true', name = button.textContent;
  buttons.forEach(other => other.setAttribute('aria-pressed', String(on && other === button)));
  const used = [...document.querySelectorAll('.tech')].filter(tech => {
    tech.classList.remove('used');
    return on && tech.textContent === name;
  });
  const turn = ++flight;
  document.querySelectorAll('.fly').forEach(chip => chip.remove());
  used.forEach((tech, i) => {
    if (event.detail && !calm.matches) fly(button, tech, i * 90, () => turn === flight);
    else tech.classList.add('used');
  });
  found.textContent = on ? `${name} is used in ${used.map(tech => tech.closest('article').querySelector('h3').textContent).join(' and ')}.` : hint;
  move(found, [{ opacity: 0, transform: 'translateY(8px)' }, {}], 240);
  if (!used.length) return;
  const box = used[0].getBoundingClientRect();
  if (wide.matches && (box.top < 60 || box.bottom > innerHeight)) drive(used[0].closest('article'));
}));

// A chip carries the skill to the project that uses it. It follows the project while the page scrolls.
function fly(button, tech, delay, wanted) {
  const start = button.getBoundingClientRect(), chip = document.createElement('span');
  chip.className = 'fly';
  chip.textContent = button.textContent;
  chip.setAttribute('aria-hidden', 'true');
  document.body.append(chip);
  const begin = performance.now() + delay;
  requestAnimationFrame(function step(now) {
    if (!wanted()) return chip.remove();
    const t = Math.max(0, Math.min(1, (now - begin) / 640)), end = tech.getBoundingClientRect();
    const eased = 1 - (1 - t) ** 3;
    const x = start.left + (end.left - start.left) * eased;
    const y = start.top + (end.top - start.top) * eased - Math.sin(Math.PI * eased) * 46;
    chip.style.transform = `translate(${x}px,${y}px)`;
    if (t < 1) return requestAnimationFrame(step);
    chip.remove();
    tech.classList.add('used');
    move(tech, [{ transform: 'scale(1.18)' }, {}], 280);
  });
}

// Everything below adds motion to content that is already on the page. Without it nothing is hidden.
const ease = 'cubic-bezier(.23,1,.32,1)';
function move(el, frames, duration, options) {
  if (!calm.matches) return el.animate(frames, { duration, easing: ease, fill: 'backwards', ...options });
}

// The line under the bar slides to the current section.
const bar = $('.bar');
const marker = document.createElement('i');
marker.className = 'marker';
bar.append(marker);
function placeMarker() {
  const link = links.find(a => a.hasAttribute('aria-current'));
  const box = link?.getBoundingClientRect();
  marker.style.opacity = box?.width ? 1 : 0;
  if (box?.width) marker.style.transform = `translateX(${box.left - bar.getBoundingClientRect().left}px) scaleX(${box.width / 100})`;
}

// The bus reaches a stop: the stop rings, the title steps forward and the bullets hop in turn.
function pulse(stop, delay = 0) {
  move(stop, [{ transform: 'none' }, { transform: 'scale(1.6)', offset: .35 }, { transform: 'none' }], 420, { delay, pseudoElement: '::before' });
}
function arrive(stop) {
  pulse(stop);
  move(stop.querySelector('h3') ?? stop.querySelector('dt'), [{ transform: 'none' }, { transform: 'translateX(8px)', offset: .35 }, { transform: 'none' }], 420);
  stop.querySelectorAll('li').forEach((li, i) => move(li, [{ transform: 'none' }, { transform: 'translateY(-6px) rotate(90deg)', offset: .4 }, { transform: 'rotate(90deg)' }], 380, { delay: 60 + i * 70, pseudoElement: '::before' }));
}

// Letters of the name can be played with.
const name = $('#name');
name.setAttribute('aria-label', name.textContent);
name.replaceChildren(...name.textContent.split(' ').flatMap((word, i) => {
  const box = document.createElement('span');
  box.className = 'word';
  box.setAttribute('aria-hidden', 'true');
  box.append(...[...word].map(letter => Object.assign(document.createElement('span'), { textContent: letter })));
  return i ? [' ', box] : [box];
}));
const letters = [...name.querySelectorAll('.word span')];
const hop = (letter, delay = 0) => move(letter, [{ transform: 'none', easing: ease }, { transform: 'translateY(-.16em) rotate(-5deg)', offset: .35, easing: 'cubic-bezier(.77,0,.175,1)' }, { transform: 'none' }], 460, { delay });
name.addEventListener('pointerover', event => {
  if (event.pointerType === 'mouse' && letters.includes(event.target)) hop(event.target);
});
name.addEventListener('click', () => letters.forEach((letter, i) => hop(letter, i * 35)));

// Entrances wait, paused, until their part of the page comes into view.
let waiting = [];
function enter(host, parts) {
  const motions = parts.flatMap(([el, frames, duration, options]) => el ? [move(el, frames, duration, options)] : []);
  motions.forEach(motion => motion.pause());
  waiting.push({ host, motions });
}
const fromLeft = [{ opacity: 0, transform: 'translateX(-28px)' }, {}];
const rise = [{ opacity: 0, transform: 'translateY(16px)' }, {}];
const pop = [{ transform: 'scale(0)' }, {}];
// Splits text only while it moves, so screen readers and copying get the plain text back.
function pieces(el, separator, step, delay, frames = rise) {
  const text = el.textContent;
  const spans = text.split(separator).map(part => Object.assign(document.createElement('span'), { className: 'piece', textContent: part }));
  el.replaceChildren(...spans.flatMap((span, i) => i && separator ? [separator, span] : [span]));
  const parts = spans.map((span, i) => [span, frames, 380, { delay: delay + i * step }]);
  return [parts, () => el.replaceChildren(text)];
}
function lookIn(all = false) {
  const atEnd = scrollY >= range() - 2, limit = innerHeight * .93;
  waiting = waiting.filter(({ host, motions }) => {
    const box = host.getBoundingClientRect();
    if (!all && !atEnd && box.top > limit) return true;
    motions.forEach(motion => all || box.bottom < 0 ? motion.finish() : motion.play());
    return false;
  });
}
function prepare() {
  // The name drives in with its last letter in front, like the bus.
  enter(name, letters.map((letter, i) => [letter, [{ opacity: 0, transform: 'translateX(-1.1em)' }, {}], 700, { delay: (letters.length - 1 - i) * 32 }]));
  enter(bar, [...bar.querySelectorAll('a')].map((a, i) => [a, [{ opacity: 0, transform: 'translateY(-100%)' }, {}], 380, { delay: i * 35 }]));
  const summary = $('.summary'), [words, whole] = pieces(summary, ' ', 11, 180);
  enter(summary, words);
  waiting.at(-1).motions.at(-1).finished.then(whole, () => {});
  [$('#contact'), ...document.querySelectorAll('.reach')].forEach((el, i) => enter(el, [[el, fromLeft, 420, { delay: 200 + i * 60 }]]));
  enter($('#skills'), [[$('#skills'), fromLeft, 420, { delay: 260 }]]);
  [...document.querySelectorAll('.panel dl > div')].forEach((row, i) => enter(row, [
    [row.querySelector('dt'), fromLeft, 420, { delay: 320 + i * 70 }], [row.querySelector('dd'), rise, 420, { delay: 370 + i * 70 }],
  ]));
  enter(found, [[found, rise, 420, { delay: 560 }]]);
  enter($('.links'), [...$('.links').children].map((el, i) => [el, rise, 420, { delay: 620 + i * 60 }]));
  enter(entries, [[line, [{ transform: 'scaleY(0)' }, {}], 900, { delay: 200, pseudoElement: '::before' }], [bus, [{ opacity: 0 }, {}], 200, { delay: 200 }]]);
  entries.querySelectorAll('h2').forEach(h2 => enter(h2, [[h2, [
    { clipPath: 'inset(0 0 100% 0)', transform: 'translateY(60%)' }, { clipPath: 'inset(-10% -10% -30% -10%)', transform: 'none' },
  ], 560]]));
  stops.forEach(stop => {
    enter(stop, [
      [stop, pop, 360, { pseudoElement: '::before' }],
      [stop.querySelector('h3'), fromLeft, 460, { delay: 40 }],
      [stop.querySelector('.place'), fromLeft, 460, { delay: 90 }],
    ]);
    const when = stop.querySelector('.when');
    if (when) {
      const [digits, plain] = pieces(when, '', 16, 120, [{ opacity: 0, transform: 'translateY(-90%)' }, {}]);
      enter(when, digits);
      waiting.at(-1).motions.at(-1).finished.then(plain, () => {});
    }
    stop.querySelectorAll('p:not(.place,.when)').forEach(p => enter(p, [[p, rise, 420, { delay: 130 }]]));
    stop.querySelectorAll('li').forEach((li, i) => enter(li, [
      [li, fromLeft, 420, { delay: 130 + i * 60 }], [li, pop, 320, { delay: 240 + i * 60, pseudoElement: '::before' }],
    ]));
    stop.querySelectorAll('dl > div').forEach((row, i) => enter(row, [
      [row.querySelector('dt'), fromLeft, 420, { delay: i % 2 * 70 }], [row.querySelector('dd'), rise, 420, { delay: 60 + i % 2 * 70 }],
    ]));
  });
}
addEventListener('scroll', () => lookIn(), { passive: true });
addEventListener('resize', () => lookIn());
addEventListener('beforeprint', () => lookIn(true));
calm.addEventListener('change', () => { if (calm.matches) { lookIn(true); bus.style.scale = ''; } });
document.fonts.ready.then(() => { measure(); follow(); });

if (!calm.matches) prepare();
// If the clipboard is unavailable, select the text for manual copying.
document.querySelectorAll('.copy').forEach(button => {
  const status = $('#copy-status');
  const label = button.getAttribute('aria-label');
  let timer;
  const say = (text, name, done) => {
    button.textContent = text;
    button.setAttribute('aria-label', name);
    button.classList.toggle('done', done);
  };
  button.hidden = false;
  button.addEventListener('click', async () => {
    clearTimeout(timer);
    status.textContent = '';
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
      status.textContent = label.replace('Copy', 'Copied') + '.';
      say('Copied', status.textContent, true);
    } catch {
      const range = document.createRange();
      range.selectNodeContents(button.previousElementSibling);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      status.textContent = 'Text selected. Use your device’s Copy command.';
      say('Selected', status.textContent, false);
    }
    timer = setTimeout(() => say('Copy', label, false), 1800);
  });
});

measure();
if (location.hash) visit(location.hash, 'auto');
at = calm.matches ? along() : Math.max(0, along() - 60);
draw();
follow();
lookIn();
started = true;
