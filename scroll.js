// Scrolling drives the drawings: this file measures how far each part has come up the screen and scroll.css draws it.
// Start and end are heights in the window: 1 is the bottom edge, 0 is the top.
(() => {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const root = document.documentElement;
  const plan = [
    ['.proof', 1, .76], ['.record', .9, .5], ['.minute', .85, .3], ['svg.walk', .85, .3], ['.flow', .8, .25],
    ['.shot img, .case-shot img, .study figure img', 1, .5],
    ['.proof > h2, .work > h2, .years h2, .know h2, .learn h2, .close h2, .board h2, .reading h2, .next h2, .entries h2', .95, .6]
  ];
  const parts = plan.flatMap(([find, start, end]) => [...document.querySelectorAll(find)].map(node => ({ node, start, end, now: -1 })));
  for (const { node } of parts) {
    if (node.matches('h2')) node.classList.add('writes');
    if (node.matches('.record, .minute')) [...node.children].forEach((child, i) => child.style.setProperty('--n', i));
    if (node.matches('svg.walk')) for (const path of node.querySelectorAll('path[class]')) path.setAttribute('pathLength', 1);
  }
  root.classList.add('scrolls');

  // Positions are measured when the layout changes, not on every scroll.
  function measure() {
    const most = Math.max(1, root.scrollHeight - innerHeight - 2);
    for (const part of parts) {
      const top = part.node.getBoundingClientRect().top + scrollY;
      // A part near the end of the page must still be able to finish, and one on the first screen starts with the scroll.
      part.to = Math.min(top - innerHeight * part.end, most);
      part.from = Math.max(0, Math.min(top - innerHeight * part.start, part.to - 120));
    }
    const square = document.querySelector('.hero .schematic .mover')?.getBoundingClientRect(), proof = document.querySelector('.proof');
    if (square && proof) { proof.style.setProperty('--left', `${square.left}px`); proof.style.setProperty('--right', `${root.clientWidth - square.right}px`); }
    draw();
  }

  // A wheel moves in jumps, so each part eases towards its place and stops there.
  let running = 0;
  function draw(ease = 1) {
    let busy = false;
    for (const part of parts) {
      const goal = part.to <= 0 ? 1 : Math.min(1, Math.max(0, (scrollY - part.from) / (part.to - part.from)));
      if (goal === part.now) continue;
      const next = part.now < 0 || Math.abs(goal - part.now) < .002 ? goal : part.now + (goal - part.now) * ease;
      part.now = next; part.node.style.setProperty('--p', next.toFixed(4));
      if (next !== goal) busy = true;
    }
    return busy;
  }
  const step = () => { running = draw(.22) ? requestAnimationFrame(step) : 0; };
  addEventListener('scroll', () => { running ||= requestAnimationFrame(step); }, { passive: true });
  new ResizeObserver(measure).observe(document.body);
  addEventListener('resize', measure);
  measure();
})();
