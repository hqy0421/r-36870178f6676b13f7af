import { describeBlocks } from '../release/comparison.js'
import { gateSummary } from '../release/admission.js'
import { codeLabel } from '../catalog/charmap.js'
import { timelineView } from './timeline.js'
import { lineReviewPanel } from './line-review.js'
import { receiptPanel } from './receipt.js'
import { bytes, details, element, facts, ms, readingTime, selectField, signed, table } from './elements.js'

function requestsPanel(proof) {
  const start = proof.log.find(mark => mark.stage === 'request').at
  const rows = proof.samples.map(sample => [
    sample.volume,
    ms(sample.start - start),
    ms(sample.waiting),
    ms(sample.receiving),
    bytes(sample.transfer),
    bytes(sample.decoded),
    sample.responseStatus,
    sample.protocol,
  ])
  return details('Font requests · ' + rows.length, facts([
    ['Busy interval', ms(proof.network.busy)],
    ['Peak in flight', proof.network.peak],
    ['Decoded', bytes(proof.network.decoded)],
    ['Zero-transfer hits', proof.network.cached],
  ]), table(['Volume', 'Start', 'Wait', 'Receive', 'Wire', 'Decoded', 'Status', 'Protocol'], rows))
}

function membershipPanel(proof) {
  const tickets = proof.tickets.map(ticket => [
    ticket.id,
    ticket.sample,
    ticket.status,
    ticket.member ? 'yes' : 'no',
    ticket.checked ? 'yes' : 'no',
    ms(ticket.settled - ticket.created),
    ticket.error || '—',
  ])
  const events = proof.setEvents.map(row => [
    ms(row.time - proof.log[0].at),
    row.type,
    row.setStatus,
    row.families.map(family => family.split('-').at(-1)).join(', ') || '—',
  ])
  return details('FontFaceSet · ' + tickets.length + ' faces',
    table(['Volume', 'Requested text', 'Status', 'Member', 'Checked', 'Load', 'Error'], tickets),
    table(['At', 'Event', 'Set', 'Volumes'], events, 'Font set events'),
  )
}

function inkPanel(proof) {
  const panel = element('div')
  const picker = element('div')
  const grid = element('div')
  const ids = [...new Set(proof.ink.map(row => row.block))]
  const render = id => {
    const rows = proof.ink.filter(row => !id || row.block === id).map(row => [
      row.block,
      row.character,
      codeLabel(row.point),
      row.volume ?? 'unmapped',
      row.inkPixels,
      row.width.toFixed(2),
      row.fallbackWidth.toFixed(2),
      row.match ? 'yes' : 'no',
      row.available ? 'available' : 'held',
    ])
    grid.replaceChildren(table(['Block', 'Glyph', 'Code', 'Volume', 'Ink px', 'Advance', 'Substitute', 'Matches', 'Result'], rows))
  }
  picker.append(selectField('Filter glyph readings', [
    { value: '', label: 'All display blocks' },
    ...ids.map(id => ({ value: id, label: id })),
  ], '', render))
  panel.append(picker, grid)
  render('')
  return details('Glyph evidence · ' + proof.ink.length + ' claims', panel)
}

function layoutPanel(proof) {
  const blocks = describeBlocks(proof)
  const rows = blocks.map(row => [
    row.id,
    row.before + ' → ' + row.lines,
    row.visibleLines,
    signed(row.dy, 1) + ' px',
    signed(row.heightChange, 1) + ' px',
    row.entered ? 'entered' : row.left ? 'left' : row.visible ? 'visible' : 'outside',
    row.missing || '—',
  ])
  const shifts = proof.movement.records.map(row => [
    ms(row.time - proof.movement.start),
    row.value.toFixed(6),
    row.owned ? 'paper' : 'outside',
    row.recentInput ? 'yes' : 'no',
    [...new Set(row.sources.map(source => source.block).filter(Boolean))].join(', ') || '—',
  ])
  return details('Paper geometry · ' + blocks.length + ' blocks',
    table(['Block', 'Lines', 'In frame', 'Vertical travel', 'Height change', 'Frame', 'Missing'], rows),
    table(['At', 'Score', 'Owner', 'Recent input', 'Sources'], shifts, 'LayoutShift entries'),
    facts([
      ['Paper visible before', (proof.frameBefore.ratio * 100).toFixed(1) + '%'],
      ['Paper visible after', (proof.frameAfter.ratio * 100).toFixed(1) + '%'],
      ['Browser viewport', proof.frameAfter.width + ' × ' + proof.frameAfter.height],
      ['Pixel ratio', proof.frameAfter.scale],
    ]),
    details('Line clipping on paper', lineReviewPanel(proof)),
  )
}

function comparisonPanel(comparison) {
  const blockRows = comparison.blocks.map(row => [
    row.id,
    row.presence,
    signed(row.lineChange),
    row.visibleBefore ? 'visible' : 'outside',
    row.visibleAfter ? 'visible' : 'outside',
    row.missingBefore || '—',
    row.missingAfter || '—',
  ])
  const volumeRows = comparison.volumes.map(row => [
    row.id,
    signed(row.countChange),
    signed(row.byteChange),
    ms(row.spanBefore),
    ms(row.spanAfter),
  ])
  return details('Compare with pinned reading',
    facts([
      ['Edition', comparison.sameEdition ? 'Same specimen' : 'Different specimens'],
      ['Language', comparison.languageBefore + ' → ' + comparison.languageAfter],
      ['Shift change', signed(comparison.shiftChange, 6)],
    ]),
    table(['Block', 'Presence', 'Line Δ', 'Before', 'After', 'Missing before', 'Missing after'], blockRows),
    table(['Volume', 'Request Δ', 'Byte Δ', 'Before', 'After'], volumeRows),
  )
}

export class ReadingPanel {
  constructor(root, tray) {
    this.root = root
    this.tray = tray
  }

  render(proof, verdict) {
    this.timeline?.dispose()
    this.timeline = null
    if (!proof) {
      this.root.replaceChildren(element('p', 'Measure the current edition to inspect its type and layout.', 'note'))
      return
    }
    const status = element('h3', verdict.allowed ? 'Ready to print' : 'Impression held')
    status.className = verdict.allowed ? 'pass' : 'hold'
    const groups = gateSummary(verdict)
    const reasons = element('ul', '', 'reasons')
    for (const item of groups) {
      const message = item.detail + (item.targets.length ? ' ' + item.targets.join(', ') : '')
      reasons.append(element('li', message))
    }
    const summary = facts([
      ['Reading', readingTime(proof.measuredAt)],
      ['Glyphs available', proof.ink.filter(row => row.available).length + ' / ' + proof.ink.length],
      ['Paper shift', proof.movement.value.toFixed(6)],
      ['Allowance', proof.draft.budget],
      ['Transferred', bytes(proof.network.transferred)],
      ['Request span', ms(proof.network.span)],
    ])
    const choices = this.tray.proofs.map(item => ({
      value: item.run,
      label: item.draft.name + ' · ' + item.draft.language + ' · ' + readingTime(item.measuredAt),
    }))
    const pin = selectField('Reference reading', [{ value: '', label: 'No comparison' }, ...choices], this.tray.pinned ?? '', run => {
      this.tray.pin(run)
      this.render(proof, verdict)
    })
    this.timeline = timelineView(proof)
    this.root.replaceChildren(status, reasons, summary, this.timeline.root, requestsPanel(proof), membershipPanel(proof),
      inkPanel(proof), layoutPanel(proof), receiptPanel(proof, verdict), pin)
    this.timeline.start()
    const comparison = this.tray.comparison(proof)
    if (comparison) this.root.append(comparisonPanel(comparison))
  }
}
