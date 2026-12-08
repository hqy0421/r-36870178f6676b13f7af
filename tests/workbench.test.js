import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { openLibrary } from '../catalog/library.js'
import { unicodeDescriptor } from '../catalog/charmap.js'
import { advanceProfile } from '../catalog/metrics.js'
import { createDeskServer } from '../delivery/server.js'
import { activeBlocks, ComposingDesk, draftKey } from '../edition/document.js'
import { chooseVolumes, orderFamilies, reconcileFootprint } from '../edition/demand.js'
import { checkCopy } from '../edition/copy-review.js'
import { layoutDelta } from '../evidence/geometry.js'
import { reviewLineGeometry } from '../evidence/line-review.js'
import { summarizeNetwork } from '../evidence/network.js'
import { chartIntervals, timeTicks } from '../evidence/timeline.js'
import { judgeEdition } from '../release/admission.js'
import { PrintRack } from '../release/rack.js'
import { ReadingTray, compareProofs } from '../release/comparison.js'
import { readingsReceipt, receiptCSV } from '../release/receipt.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const [sample] = JSON.parse(await readFile(new URL('../assets/editions.json', import.meta.url), 'utf8'))
const library = await openLibrary(root)
const volumes = library.catalog()
const block = (id, x, y, width, height, visible) => {
  const box = { x, y, width, height, right: x + width, bottom: y + height }
  return { id, box, lines: [box], lineCount: 1, visible, visibleLines: Number(visible) }
}

function proof(run = 'print-ready') {
  const claims = [{ block: 'museum', point: 78, volume: 'latin', character: 'N' }]
  const url = 'http://127.0.0.1/fonts/latin.ttf'
  const paper = { x: 0, y: 0, width: 100, height: 100, right: 100, bottom: 100 }
  const before = { paper, blocks: [block('museum', 8, 8, 81, 15, true)], at: 10 }
  const after = { paper, blocks: [block('museum', 8, 10, 89, 15, true)], at: 30 }
  return {
    schema: 1, run, measuredAt: '2026-12-08T10:00:00.000Z', draft: structuredClone(sample), key: draftKey(sample),
    frameBefore: { complete: true }, frameAfter: { complete: true },
    plan: { claims, requests: [{ id: 'latin', sample: 'N', blocks: ['museum'] }] },
    finalPlan: { claims }, movement: { supported: true, value: 0.04, records: [] },
    tickets: [{ id: 'latin', url, status: 'loaded', member: true, checked: true, sample: 'N', created: 8, settled: 13 }],
    samples: [{ url, start: 8, end: 13, decoded: 600, transfer: 900, volume: 'latin', responseStatus: 200 }],
    ink: [{ ...claims[0], available: true, inkPixels: 60 }], before, after, delta: layoutDelta(before, after),
    network: { transferred: 900, count: 1 }, log: [{ stage: 'compose', at: 0 }],
  }
}

test('catalogue reads shipped TrueType tables and actual glyph contours', () => {
  assert.deepEqual(volumes.map(volume => volume.id), ['latin', 'greek', 'figures'])
  const greek = library.specimen('greek', 'Ω'.codePointAt(0))
  assert.ok(greek.contours.length >= 7)
  assert.ok(greek.metrics.advance > greek.bounds.right)
  assert.equal(library.specimen('latin', 'Ω'.codePointAt(0)), null)
  assert.match(volumes[0].names.license, /^CC0/)
  assert.equal(unicodeDescriptor([65, 66, 68, 65]), 'U+0041-42, U+0044')
  assert.equal(advanceProfile([900, 800, 800, 600]).median, 800)
})

test('draft normalization versions only effective changes and stores language copy', () => {
  const desk = new ComposingDesk(sample)
  const seen = []
  const unsubscribe = desk.subscribe((state, version) => seen.push([state.language, version]))
  desk.configure({ language: 'en' })
  desk.configure({ language: 'el' })
  desk.editBlock('museum', 'el', 'ΝΕΟ', 'mast')
  desk.moveBlock('museum', 1)
  unsubscribe()
  assert.deepEqual(seen, [['el', 2], ['el', 3], ['el', 4]])
  assert.equal(activeBlocks(desk.current)[1].text, 'ΝΕΟ')
  assert.equal(desk.current.blocks[1].copy.en, 'NIGHT ARCHIVE')
  assert.throws(() => desk.configure({ delay: 1.5 }), /whole milliseconds/)
})

test('allocation ties visible branded claims to catalogued volumes', () => {
  const blocks = [
    { id: 'hero', branded: true, text: 'AAA Ω 4 Ж' },
    { id: 'copy', branded: false, text: 'C' },
    { id: 'later', branded: true, text: '77' },
  ]
  const frame = { blocks: [{ id: 'hero', visible: true }, { id: 'copy', visible: true }] }
  const first = chooseVolumes(blocks, frame, volumes)
  assert.deepEqual(first.requests.map(item => item.sample), ['A', 'Ω', '4'])
  assert.equal(first.missing[0].character, 'Ж')
  frame.blocks.push({ id: 'later', visible: true })
  const next = chooseVolumes(blocks, frame, volumes)
  assert.deepEqual(reconcileFootprint(first, next).map(item => item.character), ['7'])
  assert.equal(orderFamilies(next.requests, [{ id: 'figures', status: 'loaded', family: 'test' }], 'later', 'serif'), '"test", serif')
  const precheck = checkCopy(blocks[0].text, volumes)
  assert.equal(precheck.byVolume.get('latin')[0].count, 3)
})

test('line review distinguishes clipping from a wholly out-of-frame row', () => {
  const reading = proof()
  const trailing = block('object', 0, 103, 60, 15, false)
  const partly = block('object', 0, 95, 54, 15, true)
  reading.before.blocks.push(trailing)
  reading.after.blocks.push(partly)
  const review = reviewLineGeometry(reading)
  assert.deepEqual(review.summary.before, { full: 1, clipped: 0, outside: 1 })
  assert.deepEqual(review.summary.after, { full: 1, clipped: 1, outside: 0 })
  assert.equal(review.views.find(item => item.id === 'object').gained, 1)
})

test('resource summary combines concurrent requests and timeline allocates rows', () => {
  const samples = [
    { start: 0, end: 5, transfer: 80, decoded: 40 },
    { start: 1, end: 4, transfer: 0, decoded: 30 },
    { start: 6, end: 9, transfer: 60, decoded: 20 },
  ]
  const summary = summarizeNetwork(samples)
  assert.deepEqual([summary.transferred, summary.cached, summary.busy, summary.peak], [140, 1, 8, 2])
  assert.deepEqual(chartIntervals(samples.map(row => ({ time: row.start, finish: row.end }))).intervals.map(row => row.row), [0, 1, 0])
  assert.deepEqual(timeTicks(450, 5), [0, 100, 200, 300, 400])
})

test('gate separately catches crop, stale text, unavailable glyphs and excessive motion', () => {
  const okay = proof()
  assert.equal(judgeEdition(sample, okay).allowed, true)
  assert.equal(judgeEdition({ ...sample, language: 'el' }, okay).reasons[0].code, 'stale-copy')
  const failed = structuredClone(okay)
  failed.frameAfter.complete = false
  failed.movement.value = 0.12
  failed.ink[0].available = false
  failed.samples[0].decoded = 0
  assert.deepEqual(judgeEdition(sample, failed).reasons.map(reason => reason.code),
    ['cropped-screen', 'shift-budget', 'unobserved-face', 'missing-ink'])
})

test('rack persists valid impressions and rejects a held edition without changing current', async () => {
  const store = new Map()
  const storage = { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value) }
  const rack = new PrintRack(storage)
  const record = await rack.publish(sample, proof('first'), volumes)
  assert.equal(record.volumes[0].digest, volumes[0].digest)
  assert.equal((await rack.publish(sample, proof('first'), volumes)).run, 'first')
  const next = proof('held')
  next.movement.value = 0.95
  await assert.rejects(rack.publish(sample, next, volumes), /^Error: Print held/)
  assert.equal(new PrintRack(storage).current().run, 'first')
  assert.equal(rack.state().items.length, 1)
  await rack.withdraw('first')
  assert.equal(rack.current(), null)
})

test('pinned comparison survives eviction and receipt preserves actual wire bytes', () => {
  const old = proof('old')
  const next = proof('next')
  next.samples[0].transfer = 1400
  const tray = new ReadingTray(2)
  tray.keep(old)
  tray.pin(old.run)
  tray.keep(next)
  tray.keep(proof('third'))
  assert.deepEqual(tray.proofs.map(item => item.run), ['third', 'old'])
  assert.equal(compareProofs(old, next).volumes[0].byteChange, 500)
  const receipt = readingsReceipt(next, { allowed: true, reasons: [] })
  const csv = receiptCSV(receipt, new Set(['resource']))
  assert.match(csv, /"1400","bytes","200"/)
  assert.doesNotMatch(csv, /"glyph",/)
})

test('loopback server serves bytes indexed by etag and normal revalidation', async t => {
  const server = await createDeskServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => server.close(resolve)))
  const url = 'http://127.0.0.1:' + server.address().port
  const [home, catalogue, glyph, face] = await Promise.all([
    fetch(url), fetch(url + '/api/catalog'), fetch(url + '/api/glyph/greek/937'), fetch(url + '/fonts/greek.ttf?delay=5'),
  ])
  assert.match(await home.text(), /<title>FontWindow/)
  assert.equal((await catalogue.json()).length, 3)
  assert.equal((await glyph.json()).label, 'U+03A9')
  assert.equal(face.headers.get('content-type'), 'font/ttf')
  assert.equal(face.headers.get('server-timing'), 'hold;dur=5')
  const bytes = await face.arrayBuffer()
  assert.equal(bytes.byteLength, volumes[1].fileBytes)
  const repeated = await fetch(url + '/fonts/greek.ttf?delay=5', { headers: { 'If-None-Match': face.headers.get('etag') } })
  assert.equal(repeated.status, 304)
})
