import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { openLibrary } from '../catalog/library.js'
import { draftKey } from '../edition/document.js'
import { judgePrintSet, printSetRecord } from '../release/admission.js'
import { PrintRack, rackColumns, sheetOf } from '../release/rack.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const [sample] = JSON.parse(await readFile(new URL('../assets/editions.json', import.meta.url), 'utf8'))
const library = await openLibrary(root)
const volumes = library.catalog()

function box(id, x, y, width, height) {
  const paper = { x: 0, y: 0, width: 100, height: 100, right: 100, bottom: 100 }
  return { id, box: { x, y, width, height, right: x + width, bottom: y + height }, lines: [{ x, y, width, height }], lineCount: 1, visible: true, visibleLines: 1 }
}

function proofFor(screen, run, mutate = {}) {
  const draft = { ...structuredClone(sample), screen }
  const url = 'http://127.0.0.1/fonts/latin.ttf'
  const paper = { x: 0, y: 0, width: 350, height: 360, right: 350, bottom: 360 }
  const base = {
    schema: 1, run, measuredAt: '2026-12-09T10:00:00.000Z',
    draft, key: draftKey(draft),
    frameBefore: { complete: true }, frameAfter: { complete: true },
    plan: { claims: [{ block: 'museum', point: 78, volume: 'latin', character: 'N' }], requests: [{ id: 'latin', sample: 'N', blocks: ['museum'] }] },
    finalPlan: { claims: [{ block: 'museum', point: 78, volume: 'latin', character: 'N' }] },
    movement: { supported: true, value: 0.04, records: [] },
    tickets: [{ id: 'latin', url, status: 'loaded', member: true, checked: true, sample: 'N', created: 8, settled: 13 }],
    samples: [{ url, start: 8, end: 13, decoded: 600, transfer: 900, volume: 'latin', responseStatus: 200 }],
    ink: [{ block: 'museum', point: 78, volume: 'latin', character: 'N', available: true, inkPixels: 60 }],
    before: { paper, blocks: [box('museum', 8, 8, 81, 15)] },
    after: { paper, blocks: [box('museum', 8, 10, 89, 15)] },
    network: { transferred: 900, count: 1 }, log: [{ stage: 'compose', at: 0 }],
  }
  return { ...base, ...mutate, draft, key: draftKey(draft) }
}

function wideMissingGlyph() {
  const ticket = proofFor('ticket', 'ticket-clean')
  ticket.run = 'ticket-wide-zh'
  ticket.key = draftKey(ticket.draft)
  ticket.finalPlan.claims = [
    ...ticket.finalPlan.claims,
    { block: 'afterword', point: 0x0416, volume: null, character: 'Ж' },
  ]
  ticket.ink = [
    ...ticket.ink,
    { block: 'afterword', point: 0x0416, volume: null, character: 'Ж', available: false, inkPixels: 0 },
  ]
  return ticket
}

test('print set admits both columns and tags every reason with its screen', () => {
  const label = proofFor('label', 'label-clean')
  const ticket = wideMissingGlyph()
  const set = judgePrintSet(sample, [label, ticket])
  assert.equal(set.allowed, false)
  assert.deepEqual(set.columns.map(column => column.screen), ['label', 'ticket'])
  assert.equal(set.columns[0].allowed, true, 'narrow Cabinet label passes on its own')
  assert.equal(set.columns[1].allowed, false)
  const hold = set.reasons.find(reason => reason.screen === 'ticket' && reason.code === 'unmapped')
  assert.ok(hold, 'wide Ticket column carries the extra missing glyph')
  assert.match(hold.target, /Ж/)
  assert.equal(set.reasons.some(reason => reason.screen === 'label'), false)
  assert.throws(() => printSetRecord(sample, [label, ticket], volumes), /^Error: Print held: Ticket column/)
})

test('a shift-budget overrun in one column holds the whole set', () => {
  const label = proofFor('label', 'label-shift-ok', { movement: { supported: true, value: 0.01, records: [] } })
  const ticket = proofFor('ticket', 'ticket-shift-held', { movement: { supported: true, value: 0.95, records: [] } })
  const set = judgePrintSet(sample, { label, ticket })
  assert.equal(set.allowed, false)
  const shift = set.reasons.find(reason => reason.screen === 'ticket' && reason.code === 'shift-budget')
  assert.ok(shift)
  assert.equal(set.columns[0].allowed, true)
})

test('both columns ready builds a schema-2 set record with two mountable sheets', async () => {
  const label = proofFor('label', 'label-good')
  const ticket = proofFor('ticket', 'ticket-good')
  const record = printSetRecord(sample, [
    { screen: 'label', draft: label.draft, proof: label },
    { screen: 'ticket', draft: ticket.draft, proof: ticket },
  ], volumes)
  assert.equal(record.schema, 2)
  assert.equal(record.kind, 'print-set')
  assert.equal(record.columns.length, 2)
  assert.deepEqual(record.columns.map(sheet => sheet.screen), ['label', 'ticket'])
  assert.equal(record.columns[0].draft.screen, 'label')
  assert.equal(record.columns[1].draft.screen, 'ticket')
  assert.equal(record.columns[0].volumes[0].digest, volumes[0].digest)
  assert.deepEqual(record.columns[0].result.lines, [{ id: 'museum', count: 1 }])
  assert.equal(sheetOf(record, 'ticket').run, 'ticket-good')
  assert.deepEqual(rackColumns(record).map(column => column.screen), ['label', 'ticket'])

  const store = new Map()
  const storage = { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value) }
  const rack = new PrintRack(storage)
  const published = await rack.publishSet(sample, [label, ticket], volumes)
  assert.equal(published.schema, 2)
  assert.equal(published.columns.length, 2)
  const reopened = new PrintRack(storage)
  const state = reopened.state()
  assert.equal(state.items.length, 1)
  assert.equal(state.items[0].schema, 2)
  assert.equal(reopened.current().run, published.run)
  // Array readings through the legacy publish entry point take the set path.
  const second = await rack.publish(sample, [proofFor('label', 'label-2'), proofFor('ticket', 'ticket-2')], volumes)
  assert.equal(second.schema, 2)
  assert.equal(rack.state().items.length, 2)
})

test('held set publish leaves the rack and its original impression untouched', async () => {
  const store = new Map()
  const storage = { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value) }
  const rack = new PrintRack(storage)
  const original = await rack.publishSet(sample, [
    proofFor('label', 'original-label'),
    proofFor('ticket', 'original-ticket'),
  ], volumes)
  assert.equal(rack.current().run, original.run)

  const heldLabel = proofFor('label', 'held-label', { movement: { supported: true, value: 0.9, records: [] } })
  const heldTicket = wideMissingGlyph()
  heldTicket.run = 'held-ticket-zh'
  let heldError
  await assert.rejects(
    rack.publishSet(sample, [heldLabel, heldTicket], volumes),
    error => { heldError = error; return error instanceof Error && /^Print held:/.test(error.message) },
  )
  assert.match(heldError.message, /Cabinet label \(label\):.*Owned layout shifts/)
  assert.match(heldError.message, /Ticket column \(ticket\):.*Ж/)
  const reopened = new PrintRack(storage)
  assert.equal(reopened.current().run, original.run, 'the rack keeps hanging the original set')
  assert.equal(reopened.state().items.length, 1)
  // The original set's two columns are still individually openable.
  const current = reopened.current()
  assert.equal(sheetOf(current, 'label').run, 'original-label')
  assert.equal(sheetOf(current, 'ticket').run, 'original-ticket')
})
