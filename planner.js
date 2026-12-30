// The campus map. Every route below was printed by the Java program; nothing is calculated here except the limit check.
const routes = {
  "SCIART": "3,2 4,2 5,2 6,2 7,2 8,2 9,2 10,2 11,2 12,2 13,2 14,2 15,2",
  "SCIBUS": "3,2 4,2 4,3 4,4 4,5 4,6 4,7 4,8 3,8",
  "SCIENG": "3,2 4,2 4,3 4,4 3,4 3,5 3,6 4,6 4,7 4,8 5,8 6,8 7,8 8,8 9,8 10,8 11,8 12,8 13,8 14,8 15,8",
  "ARTSCI": "15,2 14,2 13,2 12,2 11,2 10,2 9,2 8,2 7,2 6,2 5,2 4,2 3,2",
  "ARTBUS": "15,2 14,2 14,3 14,4 14,5 14,6 14,7 14,8 13,8 12,8 11,8 10,8 9,8 8,8 7,8 6,8 5,8 4,8 3,8",
  "ARTENG": "15,2 14,2 14,3 14,4 15,4 15,5 15,6 16,6 17,6 18,6 18,7 18,8 18,9 18,10 17,10 16,10 15,10 14,10 14,9 14,8 15,8",
  "BUSSCI": "3,8 4,8 4,7 4,6 4,5 4,4 4,3 4,2 3,2",
  "BUSART": "3,8 4,8 5,8 6,8 7,8 8,8 9,8 10,8 11,8 12,8 13,8 14,8 14,7 14,6 14,5 14,4 14,3 14,2 15,2",
  "BUSENG": "3,8 4,8 5,8 6,8 7,8 8,8 9,8 10,8 11,8 12,8 13,8 14,8 15,8",
  "ENGSCI": "15,8 14,8 13,8 12,8 11,8 10,8 9,8 8,8 7,8 6,8 5,8 4,8 4,7 4,6 3,6 3,5 3,4 4,4 4,3 4,2 3,2",
  "ENGART": "15,8 14,8 14,7 14,6 15,6 15,5 15,4 16,4 17,4 18,4 18,3 18,2 18,1 18,0 17,0 16,0 15,0 14,0 14,1 14,2 15,2",
  "ENGBUS": "15,8 14,8 13,8 12,8 11,8 10,8 9,8 8,8 7,8 6,8 5,8 4,8 3,8"
};
const board = document.querySelector('.walkway'), form = board.querySelector('.pick'), walk = board.querySelector('.walk');
const calm = matchMedia('(prefers-reduced-motion:reduce)');
let shown = 'SCIART';

const show = () => {
  const { from, to, limit } = form.elements, name = field => field.selectedOptions[0].text, key = from.value + to.value;
  const route = routes[key] ? routes[key].split(' ') : [], steps = Math.max(0, route.length - 1), most = Number(limit.value), over = steps > most;
  form.querySelector('output').textContent = `${most} step${most === 1 ? '' : 's'}`;
  board.classList.toggle('over', over);
  for (const hall of board.querySelectorAll('.hall')) hall.classList.toggle('on', hall.dataset.hall === from.value || hall.dataset.hall === to.value);
  walk.setAttribute('points', route.map(cell => cell.split(',').map(n => n * 40 + 20).join()).join(' '));
  if (key !== shown && steps && !calm.matches) walk.animate([{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: 250 + steps * 22, easing: 'cubic-bezier(.77,0,.175,1)' });
  shown = key;
  board.querySelector('.answer').textContent = !steps ? `Both classes are in ${name(from)}, so there is no walk. The planner accepts them.`
    : over ? `${name(from)} to ${name(to)} is ${steps} steps and your limit is ${most}. The planner refuses the second class and saves nothing. Raise the limit, change the building or leave a gap.`
    : `${name(from)} to ${name(to)} is ${steps} steps. With a limit of ${most}, the planner accepts both classes.`;
};
form.hidden = false;
form.addEventListener('input', show);
form.addEventListener('submit', event => event.preventDefault());
show();
