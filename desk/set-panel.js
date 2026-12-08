import { screenSpec } from '../edition/formats.js'
import { element } from './elements.js'

const columnZh = { label: '柜签', ticket: '票签' }

function reasonList(reasons) {
  const list = element('ul', '', 'reasons set-reasons')
  for (const reason of reasons) {
    const target = reason.target ? ' ' + reason.target : ''
    list.append(element('li', reason.code + ' — ' + reason.detail + target))
  }
  return list
}

// Shows the two actual layouts checked by one Print submission, in the
// required order: Cabinet label (柜签, narrow) then Ticket column (票签, wide).
export function renderSetPanel(root, reading) {
  root.replaceChildren()
  if (!reading) {
    root.append(element('p',
      'One print checks both paper layouts of this draft: Cabinet label (柜签, 290 px) first, '
      + 'Ticket column (票签, 350 px) second. The whole set is released only when both columns pass.',
      'note set-hint'))
    return
  }
  const wrap = element('div', '', 'set-columns')
  for (const column of reading.columns) {
    const spec = screenSpec(column.screen)
    const card = element('div', 'set-column ' + (column.allowed ? 'pass' : 'hold'))
    card.dataset.setColumn = column.screen
    card.dataset.allowed = String(column.allowed)
    const head = element('h4')
    head.append(
      document.createTextNode((column.allowed ? 'Passed · ' : 'Held · ') + column.label + ' '),
      element('span', columnZh[column.screen] ? '(' + columnZh[column.screen] + ') ' : '', 'set-zh'),
      element('span', spec.width + '×' + spec.height + ' px', 'set-size'),
    )
    card.append(head)
    if (column.proof) {
      const volumes = column.proof.samples.map(row => row.volume)
        .filter((id, i, all) => all.indexOf(id) === i)
      const meta = element('p', '', 'set-meta note')
      meta.textContent = 'shift ' + column.proof.movement.value.toFixed(6)
        + ' · ' + column.proof.finalPlan.claims.length + ' glyph claims'
        + ' · volumes ' + (volumes.join(', ') || 'none')
      card.append(meta)
    }
    if (!column.allowed) card.append(reasonList(column.reasons))
    wrap.append(card)
  }
  root.append(wrap)
  const summary = element('p', '', 'set-summary ' + (reading.verdict.allowed ? 'pass' : 'hold'))
  summary.textContent = reading.verdict.allowed
    ? 'Both columns are print-ready; the set can be hung on the rack.'
    : 'The whole set is held because one or both columns failed; the rack keeps the previous original.'
  root.append(summary)
}
