import { readingsReceipt, receiptCSV } from '../release/receipt.js'
import { command, details, element, field } from './elements.js'

const groups = {
  edition: 'Edition decision',
  resource: 'Resource Timing',
  face: 'FontFaceSet',
  shift: 'Layout shifts',
  glyph: 'Glyph readings',
  hold: 'Hold reasons',
}

function save(name, data, type) {
  const href = URL.createObjectURL(new Blob([data], { type }))
  const link = document.createElement('a')
  link.href = href
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

export function receiptPanel(proof, verdict) {
  const receipt = readingsReceipt(proof, verdict)
  const whole = element('div')
  const selected = new Set()
  const checks = element('div', '', 'receipt-checks')
  const note = element('p', '', 'note')
  const download = command('Download selected CSV', () => {
    save(receipt.name + '.csv', receiptCSV(receipt, selected), 'text/csv;charset=utf-8')
  })
  const raw = command('Download complete reading JSON', () => {
    save(receipt.name + '.json', JSON.stringify({ proof, verdict }, null, 2), 'application/json')
  })

  function update() {
    const count = receipt.rows.filter(item => selected.has(item.kind)).length
    note.textContent = count + ' receipt rows selected.'
    download.disabled = !count
  }

  for (const [kind, label] of Object.entries(groups)) {
    const count = receipt.rows.filter(row => row.kind === kind).length
    if (!count) continue
    const input = element('input')
    input.type = 'checkbox'
    input.checked = true
    selected.add(kind)
    input.addEventListener('change', () => {
      if (input.checked) selected.add(kind)
      else selected.delete(kind)
      update()
    })
    checks.append(field(label + ' (' + count + ')', input))
  }
  const actions = element('div', '', 'actions')
  actions.append(download, raw)
  whole.append(checks, note, actions)
  update()
  return details('Measurement receipt', whole)
}
