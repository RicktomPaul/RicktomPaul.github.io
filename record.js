// Every choice is an ordinary link to its evidence, so an address such as #data can be sent to an employer.
// Without this file all three sets of evidence stay on the page.
const sets = [...document.querySelectorAll('.set')], choices = [...document.querySelectorAll('.choice')];
const proof = document.getElementById('proof'), root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const find = hash => sets.find(set => '#' + set.id === hash);

function choose(set) {
  for (const other of sets) other.classList.toggle('on', other === set);
  for (const link of choices) link.hash === '#' + set.id ? link.setAttribute('aria-current', 'true') : link.removeAttribute('aria-current');
}

for (const link of choices) link.addEventListener('click', event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const set = find(link.hash);
  choose(set);
  if (location.hash !== link.hash) history.pushState(null, '', link.hash);
  document.getElementById('said').textContent = `Showing: ${set.querySelector('h3').textContent}`;
  // A link in the first screen moves down to the evidence. In the switcher, the evidence is already in view.
  if (!link.closest('.switcher')) { set.focus({ preventScroll: true }); proof.scrollIntoView({ behavior: calm.matches || !event.detail ? 'auto' : 'smooth' }); }
  // Keyboard changes are instant; only a pointer gets the short movement.
  if (event.detail && !calm.matches) set.querySelectorAll('dl > div').forEach((row, i) => row.animate([{ opacity: .2, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 280, delay: i * 45, fill: 'backwards', easing: 'cubic-bezier(.23,1,.32,1)' }));
});

// Back and Forward change the evidence too.
addEventListener('popstate', () => choose(find(location.hash) || sets[0]));
choose(find(location.hash) || sets[0]);
// A direct link starts at the top of the evidence. The browser also scrolls to the address itself, so repeat this after the page has loaded.
if (find(location.hash)) for (const moment of ['DOMContentLoaded', 'load']) addEventListener(moment, () => requestAnimationFrame(() => proof.scrollIntoView({ behavior: 'instant' })), { once: true });

// The transit drawing: one square for each request the public API allows in a minute.
document.querySelector('.minute').innerHTML = Array.from({ length: 100 }, (_, i) => `<i class="${i < 60 ? 'map' : i < 90 ? 'look' : 'free'}"></i>`).join('');
