// The switches on the board. Everything else on these pages is plain HTML and works without this file.
document.documentElement.classList.add('js');
const said = document.querySelector('.said');
for (const button of document.querySelectorAll('.switch')) {
  const part = button.closest('.lane, .feed');
  button.disabled = false;
  button.addEventListener('click', () => {
    const off = part.classList.toggle('off');
    button.setAttribute('aria-pressed', String(!off));
    part.closest('.board').querySelector('.arrive')?.classList.remove('arrive');
    said.textContent = part.querySelector(off ? '.without' : '.with').textContent;
  });
}
