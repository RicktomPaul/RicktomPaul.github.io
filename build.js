// Every page builds itself. Each block marked data-build is framed, filled and reported in the terminal panel at the bottom.
// The panel only reports what the browser measured: files, sizes, times and the blocks on this page.
(() => {
  const root = document.documentElement, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const make = (tag, name = '', text = '') => Object.assign(document.createElement(tag), { className: name, textContent: text });
  const blocks = [...document.querySelectorAll('[data-build]')].filter(block => !block.closest('.before')), built = new Set;
  const page = location.pathname.split('/').pop() || 'index.html', opening = document.querySelector('.hero .replay');
  const inputs = ['pointerdown', 'keydown', 'wheel', 'touchstart'];

  // The panel
  const dock = make('section', 'dock'), lines = make('ol'), bar = make('div', 'made-bar'), foot = make('div');
  const status = make('p'), count = make('output'), logButton = make('button', '', 'Log'), again = make('button', '', 'Replay');
  dock.setAttribute('aria-label', 'Page build'); count.setAttribute('aria-live', 'off');
  logButton.type = again.type = 'button'; logButton.setAttribute('aria-expanded', 'false'); again.hidden = calm;
  foot.append(status, count, logButton, again); dock.append(bar, lines, foot);
  const layer = make('div', 'frames'); layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer, dock); root.classList.add('js-dock');
  // The home page has its own Replay control under the drawing. The panel's button does the same job.
  if (opening) opening.hidden = true;

  // Lines are printed one after another, so they can be read as they arrive.
  const queue = []; let printing = 0;
  function print() {
    const [kind, name, value] = queue.shift(), line = make('li', kind === '$' ? 'ask' : kind === 'done' ? 'done' : '');
    line.append(make('span', '', kind), make('span', '', name), make('span', '', value));
    lines.append(line); lines.scrollTop = lines.scrollHeight;
    status.textContent = [kind, name, value].filter(Boolean).join('  ');
    if (!calm && dock.classList.contains('open')) line.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0)' }], { duration: 130, easing: 'steps(14)' });
  }
  function log(kind, name, value = '') {
    queue.push([kind, name, value]);
    if (!printing) printing = setInterval(() => { queue.length ? print() : printing = clearInterval(printing); }, 55);
  }
  const flush = () => { while (queue.length) print(); };

  const size = bytes => bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${(bytes / 1e3).toFixed(1)} KB`;
  const seconds = ms => `${(ms / 1000).toFixed(2)} s`;
  const read = entry => log('read', decodeURI(new URL(entry.name).pathname.split('/').pop()) || page, [entry.decodedBodySize && size(entry.decodedBodySize), `${Math.max(1, Math.round((entry.responseEnd || entry.startTime) - entry.startTime))} ms`].filter(Boolean).join('  '));
  const title = block => block.tagName.toLowerCase() + (block.dataset.build ? `.${block.dataset.build}` : '');

  // One block: frame, fill, report.
  const moving = new Set;
  function settle(block) {
    if (built.has(block)) return;
    built.add(block); block.classList.add('is-built');
    bar.style.transform = `scaleX(${built.size / blocks.length})`;
    count.textContent = `${built.size}/${blocks.length} blocks`;
  }
  function build(block, delay = 0) {
    if (built.has(block)) return;
    const box = block.getBoundingClientRect(), dims = `${Math.round(box.width)} × ${Math.round(box.height)}`;
    settle(block);
    log('place', title(block), dims);
    if (calm || !box.height) return;
    const frame = make('div', 'frame'), scan = make('i'), fill = 300 + Math.min(300, box.height * .5), steps = `steps(${Math.max(4, Math.min(16, Math.round(box.height / 34)))})`;
    frame.append(make('b', '', `${title(block)}  ${dims}`), scan);
    Object.assign(frame.style, { left: `${box.left + scrollX}px`, top: `${box.top + scrollY}px`, width: `${box.width}px`, height: `${box.height}px`, color: getComputedStyle(block).color });
    layer.append(frame);
    const clip = [{ clipPath: 'inset(0 -40px 100% -40px)' }, { clipPath: 'inset(0 -40px -20px -40px)' }];
    const parts = [
      frame.animate([{ clipPath: 'inset(-26px 100% 100% 0)' }, { clipPath: 'inset(-26px -2px -2px -2px)' }], { delay, duration: 220, fill: 'backwards', easing: 'cubic-bezier(.23,1,.32,1)' }),
      block.animate(clip, { delay: delay + 170, duration: fill, fill: 'backwards', easing: steps }),
      scan.animate([{ transform: 'none' }, { transform: `translateY(${box.height - 3}px)` }], { delay: delay + 170, duration: fill, fill: 'both', easing: steps }),
      frame.animate([{ opacity: 1 }, { opacity: 0 }], { delay: delay + 200 + fill, duration: 200, fill: 'forwards' })
    ];
    for (const part of parts) moving.add(part);
    return parts[3].finished.catch(() => {}).then(() => { frame.remove(); for (const part of parts) moving.delete(part); });
  }

  // Blocks further down wait until they are scrolled to. One that was jumped past is simply shown.
  const watch = new IntersectionObserver(entries => {
    let turn = 0;
    for (const { target, isIntersecting, boundingClientRect } of entries) {
      if (isIntersecting) build(target, turn++ * 90); else if (boundingClientRect.bottom < 0) settle(target); else continue;
      watch.unobserve(target);
    }
  }, { rootMargin: '0px 0px -12% 0px' });
  addEventListener('scroll', () => { if (built.size < blocks.length && scrollY + innerHeight > root.scrollHeight - 4) for (const block of blocks) if (!built.has(block)) build(block); }, { passive: true });
  document.addEventListener('focusin', event => { const block = event.target.closest?.('[data-build]'); if (block) settle(block); });

  // The first build: what is on screen when the page opens. Any input completes it.
  let first = false;
  const label = () => { again.textContent = first || root.classList.contains('play') ? 'Skip' : 'Replay'; };
  function open() { dock.classList.add('open'); }
  function fold() { if (!dock.classList.contains('is-reading')) dock.classList.remove('open'); }
  function complete() {
    if (!first) return;
    first = false;
    for (const input of inputs) removeEventListener(input, complete);
    for (const part of [...moving]) part.finish();
    flush(); label(); fold();
  }
  async function start() {
    const began = performance.now(), playing = root.classList.contains('play');
    first = !playing; label();
    const near = blocks.filter(block => { const box = block.getBoundingClientRect(); return box.top < innerHeight * .88 && box.bottom > 0; });
    if (!calm) open();
    if (playing) { for (const block of blocks) if (block.closest('.hero')) settle(block); for (const block of blocks) if (!built.has(block)) watch.observe(block); return; }
    for (const input of inputs) addEventListener(input, complete, { passive: true });
    const work = near.map((block, i) => build(block, i * 110));
    for (const block of blocks) if (!built.has(block)) watch.observe(block);
    await Promise.all(work);
    const wait = blocks.length - built.size;
    log('done', `${near.length} on screen${wait ? `, ${wait} build as you scroll` : ''}`, seconds(performance.now() - began));
    setTimeout(() => { if (first) complete(); }, calm ? 0 : 700);
  }

  // The home page's opening removes "play" when it ends.
  let played = root.classList.contains('play'), since = performance.now();
  new MutationObserver(() => {
    const now = root.classList.contains('play');
    if (now === played) return;
    played = now; label();
    if (now) { since = performance.now(); log('$', `build ${page}`); open(); } else { log('done', `opening, ${blocks.length - built.size} blocks build as you scroll`, seconds(performance.now() - since)); flush(); setTimeout(fold, 500); }
  }).observe(root, { attributeFilter: ['class'] });

  let skip = false;
  for (const press of ['pointerdown', 'keydown']) again.addEventListener(press, () => { skip = first || root.classList.contains('play'); });
  again.addEventListener('click', () => {
    if (skip) { skip = false; return; }
    scrollTo({ top: 0, behavior: 'instant' });
    if (opening) return opening.click();
    log('$', `build ${page}`);
    watch.disconnect(); built.clear(); for (const block of blocks) block.classList.remove('is-built');
    start();
  });
  logButton.addEventListener('click', () => {
    const on = dock.classList.toggle('is-reading');
    dock.classList.toggle('open', on); logButton.setAttribute('aria-expanded', String(on)); logButton.textContent = on ? 'Close' : 'Log';
    lines.scrollTop = lines.scrollHeight;
  });

  // A choice on the page is reported too, in the words the page already uses to announce it.
  for (const live of document.querySelectorAll('[role=status]')) new MutationObserver(() => { if (live.textContent.trim()) log('set', live.textContent.trim()); }).observe(live, { childList: true, characterData: true, subtree: true });

  const note = make('li', 'note', '# Sizes and times are measured in your browser.'); lines.append(note);
  log('$', `build ${page}`);
  const [self] = performance.getEntriesByType('navigation'); if (self) read(self);
  const files = list => { for (const entry of list.getEntriesByType('resource')) if (entry.name.startsWith(location.origin) && !/favicon|mark/.test(entry.name)) read(entry); };
  files(performance); new PerformanceObserver(files).observe({ type: 'resource' });
  root.classList.add('built');
  start();
})();
