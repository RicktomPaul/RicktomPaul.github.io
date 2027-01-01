// The opening. The first screen starts as source code, and one line runs across it and leaves the finished page behind.
// The code on screen is the source of this function. It is drawn at the screen's own resolution, so there is no video to load.
(function opening() {
  const root = document.documentElement, hero = document.querySelector('.hero'), replay = hero.querySelector('.replay');
  const inputs = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'resize'];
  const typing = 800, start = 900, sweep = 1500;
  let before, turn = 0, skipping = false;

  const label = () => { replay.textContent = root.classList.contains('play') ? 'Skip' : 'Replay'; };
  const ease = t => t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;

  // Removing "play" shows the finished page at once, so any input ends the opening early.
  function finish() {
    turn++;
    before?.remove();
    root.classList.remove('play');
    for (const input of inputs) removeEventListener(input, finish);
    document.removeEventListener('visibilitychange', finish);
    label();
  }

  // A dark copy of the first screen lies over the real one. It ignores the pointer, so the real links work throughout.
  function copy() {
    const sheet = hero.cloneNode(true);
    sheet.className = 'before';
    sheet.inert = true;
    sheet.setAttribute('aria-hidden', 'true');
    sheet.prepend(document.createElement('canvas'));
    sheet.append(document.createElement('i'));
    hero.append(sheet);
    return sheet;
  }

  // Fill the sheet with code, leave room around the words, and make the code inside the name dark on light letters.
  function write(sheet, width, height, scale) {
    const layer = () => Object.assign(document.createElement('canvas'), { width: width * scale, height: height * scale }).getContext('2d');
    const page = layer(), name = layer(), origin = sheet.getBoundingClientRect();
    const size = width < 641 ? 9 : Math.max(11, width / 130), row = Math.round(size * 1.3);
    for (const pen of [page, name]) { pen.scale(scale, scale); pen.font = `500 ${size}px ui-monospace, Menlo, Consolas, monospace`; pen.textBaseline = 'middle'; }
    const cell = page.measureText('0').width, across = Math.ceil(width / cell);
    const source = String(opening).replace(/\/\/.*/g, '').replace(/\s+/g, ' ');
    const kinds = /('[^']*'|`[^`]*`)|\b(const|let|function|return|for|of|if|new|true)\b|([^'`]+?(?=\b(?:const|let|function|return|for|of|if|new|true)\b|['`]|$))/g;
    const colours = [...source.matchAll(kinds)].flatMap(part => Array(part[0].length).fill(part[1] ? '#a87b3d' : part[2] ? '#7fa9ba' : '#41687f'));
    const text = [...source.matchAll(kinds)].map(part => part[0]).join('');
    for (let y = 0, at = 0; y < height; y += row, at += across) for (let i = 0; i < across; i++) {
      const c = (at + i) % text.length;
      if (text[c] === ' ') continue;
      page.fillStyle = colours[c]; page.fillText(text[c], i * cell, y + row / 2);
      name.fillStyle = '#2b5168'; name.fillText(text[c], i * cell, y + row / 2);
    }
    for (const words of sheet.querySelectorAll('.top a, .who, .schematic ol, figcaption, .onward')) {
      const box = words.getBoundingClientRect(), high = Math.floor((box.top - origin.top - 5) / row) * row, top = high < 3 * row ? 0 : high, near = box.left - origin.left, far = box.right - origin.left;
      // No scraps of code in the margins: clear to the edge of the sheet when the words come close to it.
      const left = near < 80 ? 0 : Math.floor((near - 8) / cell) * cell, right = width - far < 80 ? width : far + 40;
      page.clearRect(left, top, right - left, Math.ceil((box.bottom - origin.top + 5 - top) / row) * row);
    }
    // Draw the name letter by letter where the page put it, and keep only the code inside the letters.
    const span = sheet.querySelector('h1 span'), mark = span.appendChild(document.createElement('b')), letters = layer(), look = getComputedStyle(span);
    mark.style.cssText = 'display:inline-block;width:0;height:0';
    const range = document.createRange(), base = mark.getBoundingClientRect().bottom - origin.top;
    letters.scale(scale, scale); letters.font = `${look.fontWeight} ${look.fontSize} ${look.fontFamily}`;
    [...span.firstChild.data].forEach((letter, i) => { range.setStart(span.firstChild, i); range.setEnd(span.firstChild, i + 1); letters.fillText(letter, range.getBoundingClientRect().left - origin.left, base); });
    mark.remove();
    name.globalCompositeOperation = 'destination-in'; name.setTransform(1, 0, 0, 1, 0, 0); name.drawImage(letters.canvas, 0, 0);
    page.globalCompositeOperation = 'destination-out'; page.setTransform(1, 0, 0, 1, 0, 0); page.drawImage(letters.canvas, 0, 0);
    page.globalCompositeOperation = 'source-over'; page.drawImage(name.canvas, 0, 0);
    return { code: page.canvas, row };
  }

  async function play() {
    const mine = ++turn;
    label();
    for (const input of inputs) addEventListener(input, finish, { passive: true });
    document.addEventListener('visibilitychange', finish);
    // The letters need their own font. A late font does not hold the page back.
    await Promise.race([document.fonts.load('800 20px Albert', 'Ricktom Paul'), new Promise(done => setTimeout(done, 500))]).catch(() => {});
    if (mine !== turn) return;
    before = copy();
    const width = hero.clientWidth, height = hero.clientHeight, scale = Math.min(devicePixelRatio || 1, width < 641 ? 3 : 2);
    const { code, row } = write(before, width, height, scale);
    const canvas = before.querySelector('canvas'), pen = canvas.getContext('2d'), line = before.lastChild;
    canvas.width = code.width; canvas.height = code.height;
    const pull = Math.min(360, width * .3), began = performance.now();
    const part = (from, size, to, wide = size) => pen.drawImage(code, from * scale, 0, size * scale, code.height, to * scale, 0, wide * scale, code.height);
    requestAnimationFrame(function frame(now) {
      if (mine !== turn) return;
      const time = Math.max(0, now - began), t = Math.min(1, Math.max(0, (time - start) / sweep)), x = ease(t) * width;
      if (time >= start + sweep) return finish();
      pen.clearRect(0, 0, canvas.width, canvas.height);
      if (time < typing) {
        // Every line of code is typed from the left, each a little out of step with its neighbours.
        for (let y = 0, i = 0; y < height; y += row, i++) {
          const done = Math.min(1, Math.max(0, (time - (i * 37 % 11) * 32) / 440)), w = Math.round((1 - (1 - done) ** 3) * code.width);
          if (w) pen.drawImage(code, 0, y * scale, w, row * scale, 0, y * scale, w, row * scale);
        }
      } else if (!t) pen.drawImage(code, 0, 0);
      else {
        // Code just ahead of the line stretches towards it and is drawn in.
        const force = Math.sin(Math.PI * t) * .72, slice = 4, from = d => d + pull * force * (1 - d / pull) ** 2;
        for (let d = 0; d < pull; d += slice) part(x + from(d), Math.max(.5, from(d + slice) - from(d)), x + d, slice);
        part(x + pull, Math.max(0, width - x - pull), x + pull);
        const heat = pen.createLinearGradient(x * scale, 0, (x + pull * .7) * scale, 0);
        heat.addColorStop(0, '#f0b65c'); heat.addColorStop(1, '#f0b65c00');
        pen.globalCompositeOperation = 'source-atop'; pen.globalAlpha = Math.min(1, force * 1.4); pen.fillStyle = heat; pen.fillRect(x * scale, 0, pull * scale, canvas.height);
        pen.globalCompositeOperation = 'source-over'; pen.globalAlpha = 1;
      }
      before.style.clipPath = `inset(0 0 0 ${x}px)`;
      line.style.transform = `translateX(${x}px)`;
      requestAnimationFrame(frame);
    });
  }

  // The press that skips the opening must not start it again, so remember what the button said when it was pressed.
  for (const press of ['pointerdown', 'keydown']) replay.addEventListener(press, () => { skipping = root.classList.contains('play'); });
  replay.addEventListener('click', () => {
    if (!skipping) { root.classList.add('play'); play(); }
    skipping = false;
  });
  replay.hidden = matchMedia('(prefers-reduced-motion:reduce)').matches;
  label();
  if (root.classList.contains('play')) play();
})();
