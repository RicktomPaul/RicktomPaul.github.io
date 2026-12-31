// Choosing a skill shows the projects that use it. The evidence itself is plain HTML in index.html.
{
  const section = document.querySelector('#skills'), cases = section.querySelector('.cases'), home = cases.parentNode
  const said = section.querySelector('[role=status]'), narrow = matchMedia('(max-width:900px)')
  const rows = [...cases.children], list = new Intl.ListFormat('en-CA')
  const nameOf = input => input.nextElementSibling.textContent
  const chosen = () => section.querySelector('input:checked')

  // A group shows which of its skills each project uses.
  for (const kind of section.querySelectorAll('.kind input')) {
    const skills = [...kind.closest('.group').querySelectorAll('.words input')]
    for (const row of rows) {
      const used = skills.filter(skill => row.querySelector(`[data-for="${skill.value}"]`)).map(nameOf)
      if (!used.length) continue
      const line = document.createElement('p')
      line.className = 'proof'; line.dataset.for = kind.value; line.textContent = `Uses ${list.format(used)}.`
      row.querySelector('.go').before(line)
    }
  }

  const show = () => {
    const input = chosen(), found = []
    for (const row of rows) {
      let yes = false
      for (const line of row.querySelectorAll('.proof')) yes = line.classList.toggle('show', line.dataset.for === input.value) || yes
      row.classList.toggle('yes', yes); row.removeAttribute('aria-hidden')
      if (yes) found.push(row.querySelector('h3').textContent); else row.setAttribute('aria-hidden', 'true')
    }
    // On a narrow screen the projects sit under the chosen group.
    const place = narrow.matches ? input.closest('.group') : home
    if (cases.parentNode !== place) place.append(cases)
    return `${nameOf(input)}: ${list.format(found)}`
  }

  section.addEventListener('change', event => {
    const before = event.target.getBoundingClientRect().top
    said.textContent = show()
    // Projects may have left the space above. Keep the pressed skill under the finger.
    const moved = event.target.getBoundingClientRect().top - before
    if (Math.abs(moved) > 1) scrollBy({ top: moved, behavior: 'instant' })
  })
  narrow.addEventListener('change', show)
  if (!chosen()) section.querySelector('[value=react]').checked = true
  show()
  section.classList.add('on')
}
