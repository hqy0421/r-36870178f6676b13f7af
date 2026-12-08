const columns = [
  'kind', 'run', 'subject', 'detail', 'start_ms', 'end_ms', 'value', 'units', 'result',
]

function row(kind, run, subject, detail, start, end, value, units, result) {
  return { kind, run, subject, detail, start_ms: start, end_ms: end, value, units, result }
}

function shifted(time, origin) {
  return Number.isFinite(time) ? Math.round((time - origin) * 1000) / 1000 : ''
}

export function readingsReceipt(proof, verdict) {
  const origin = proof.log[0].at
  const run = proof.run
  const rows = [
    row('edition', run, proof.draft.name, proof.draft.language + ' / ' + proof.draft.screen,
      0, shifted(proof.after.at, origin), proof.movement.value, 'layout-shift', verdict.allowed ? 'ready' : 'held'),
  ]
  for (const sample of proof.samples) {
    rows.push(row('resource', run, sample.volume, sample.url,
      shifted(sample.start, origin), shifted(sample.end, origin), sample.transfer, 'bytes', sample.responseStatus))
  }
  for (const ticket of proof.tickets) {
    rows.push(row('face', run, ticket.id, ticket.sample,
      shifted(ticket.created, origin), shifted(ticket.settled, origin), ticket.member, 'membership', ticket.status))
  }
  for (const shift of proof.movement.records) {
    const blocks = [...new Set(shift.sources.map(source => source.block).filter(Boolean))]
    rows.push(row('shift', run, blocks.join(' '), shift.recentInput ? 'recent input' : '',
      shifted(shift.time, origin), '', shift.value, 'layout-shift', shift.owned ? 'paper' : 'outside'))
  }
  for (const mark of proof.ink) {
    rows.push(row('glyph', run, mark.block + '/' + mark.character, mark.volume ?? '',
      '', '', mark.inkPixels, 'ink-pixels', mark.available ? 'available' : 'held'))
  }
  for (const reason of verdict.reasons) {
    rows.push(row('hold', run, reason.target, reason.detail, '', '', '', '', reason.code))
  }
  return {
    columns: columns.slice(),
    rows,
    name: proof.draft.id + '-' + proof.draft.language + '-' + run.slice(0, 8),
  }
}

function csvCell(value) {
  if (value === null || value === undefined) return ''
  const original = String(value)
  const text = typeof value === 'string' && /^[=+@\-\t\r\n]/.test(original) ? "'" + original : original
  return '"' + text.replaceAll('"', '""') + '"'
}

export function receiptCSV(receipt, kinds) {
  const visible = receipt.rows.filter(item => kinds.has(item.kind))
  const header = receipt.columns.map(csvCell).join(',')
  const body = visible.map(item => receipt.columns.map(column => csvCell(item[column])).join(','))
  return [header, ...body].join('\r\n') + '\r\n'
}
