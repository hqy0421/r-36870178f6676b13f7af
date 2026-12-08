import { checkCopy } from '../edition/copy-review.js'
import { command, element, facts, table } from './elements.js'

export function copyReview(input, volumes, isDisplay) {
  const root = element('div', '', 'copy-check')
  const note = element('div')
  const inspect = command('Check copy against volumes', () => {
    if (!isDisplay()) {
      note.replaceChildren(element('p', 'This role uses the system substitute.', 'note'))
      return
    }
    const check = checkCopy(input.value, volumes)
    const summary = facts([
      ['Explicit lines', check.lines],
      ['Unmapped characters', check.absent.length],
    ])
    const rows = check.absent.map(row => [
      row.character, row.label, row.count, 'Unmapped',
    ])
    for (const [id, items] of check.byVolume) {
      const volume = volumes.find(item => item.id === id)
      for (const item of items) {
        rows.push([item.character, item.label, item.count, volume.label])
      }
    }
    note.replaceChildren(summary)
    if (rows.length) note.append(table(['Character', 'Code', 'Occurrences', 'Volume'], rows))
  })
  input.addEventListener('input', () => note.replaceChildren())
  root.append(inspect, note)
  return root
}
