import { normalizeDraft } from '../edition/document.js'
import { printRecord, printSetRecord } from './admission.js'
import { printSetScreens, screenSpec } from '../edition/formats.js'

const storageKey = 'fontwindow.print-rack.v1'
const rackLimit = 12

function emptyRack() {
  return { version: 1, active: null, items: [] }
}

function validDate(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

// Validate one schema-1 impression (a single column sheet or a legacy print).
function readImpression(record) {
  if (record?.schema !== 1 || typeof record.run !== 'string' || !record.run.length) {
    throw new Error('Unrecognised impression record')
  }
  if (!validDate(record.printedAt) || !validDate(record.measuredAt)) {
    throw new Error('Impression has no valid date')
  }
  const draft = normalizeDraft(record.draft)
  if (!Array.isArray(record.volumes) || !record.volumes.length || !record.result) {
    throw new Error('Impression has no volume receipt')
  }
  const used = new Set()
  for (const volume of record.volumes) {
    if (!/^[a-z]+$/.test(volume.id) || used.has(volume.id)) throw new Error('Invalid impression volume')
    used.add(volume.id)
    if (volume.url !== '/fonts/' + volume.id + '.ttf' || !Array.isArray(volume.blocks)) {
      throw new Error('Invalid impression font reference')
    }
    if (!volume.blocks.every(id => draft.blocks.some(block => block.id === id))) {
      throw new Error('Impression refers to a missing block')
    }
  }
  return { ...record, draft }
}

// Validate a schema-2 print set: exactly the two paired columns, each a
// complete schema-1 sheet with its own draft, font receipts and line result.
function readSetRecord(record) {
  if (record?.schema !== 2 || record.kind !== 'print-set'
    || typeof record.run !== 'string' || !record.run.length) {
    throw new Error('Unrecognised print set record')
  }
  if (!validDate(record.printedAt) || !validDate(record.measuredAt)) {
    throw new Error('Print set has no valid date')
  }
  const draft = normalizeDraft(record.draft)
  if (!Array.isArray(record.columns) || record.columns.length !== printSetScreens.length) {
    throw new Error('A print set must contain both label columns')
  }
  const screens = new Set()
  const columns = record.columns.map(sheet => {
    const parsed = readImpression(sheet)
    if (!printSetScreens.includes(parsed.screen) || screens.has(parsed.screen)) {
      throw new Error('Print set has an invalid column')
    }
    screens.add(parsed.screen)
    return parsed
  })
  if (!printSetScreens.every(screen => screens.has(screen))) {
    throw new Error('Print set is missing a paired column')
  }
  return { ...record, draft, columns }
}

function readRecord(record) {
  if (record?.schema === 2) return readSetRecord(record)
  return readImpression(record)
}

// Uniform column view for a rack item: a set yields its two sheets, a legacy
// single impression yields its own draft screen.
export function rackColumns(record) {
  if (!record) return []
  if (record.schema === 2) {
    return record.columns.map(sheet => ({
      screen: sheet.screen,
      label: sheet.label || screenSpec(sheet.screen).label,
      zh: sheet.zh || screenSpec(sheet.screen).zh || '',
      record: sheet,
    }))
  }
  const screen = record.draft?.screen
  return [{
    screen,
    label: screen ? screenSpec(screen).label : record.draft?.name ?? 'Impression',
    zh: screen ? screenSpec(screen).zh ?? '' : '',
    record,
  }]
}

export function sheetOf(record, screen) {
  return rackColumns(record).find(column => column.screen === screen)?.record ?? null
}

export class PrintRack {
  constructor(storage) {
    this.storage = storage
  }

  state() {
    const raw = this.storage.getItem(storageKey)
    if (!raw) return emptyRack()
    const data = JSON.parse(raw)
    if (data?.version !== 1 || !Array.isArray(data.items)) throw new Error('Unreadable print rack')
    const items = data.items.map(readRecord)
    if (new Set(items.map(item => item.run)).size !== items.length) throw new Error('Duplicate impression')
    if (data.active !== null && !items.some(item => item.run === data.active)) {
      throw new Error('The active impression is missing')
    }
    return { version: 1, active: data.active, items }
  }

  async mutate(action) {
    const update = () => {
      const state = this.state()
      const result = action(state)
      this.storage.setItem(storageKey, JSON.stringify(state))
      return result
    }
    if (globalThis.navigator?.locks) {
      return navigator.locks.request(storageKey, update)
    }
    return update()
  }

  async publish(draft, proof, volumes) {
    // A collection of two column readings is a dual-column print set;
    // a single proof keeps the original single-impression contract.
    if (Array.isArray(proof) || (proof && typeof proof === 'object' && !proof.schema && (proof.label || proof.ticket || proof.columns))) {
      return this.publishSet(draft, proof, volumes)
    }
    const record = readRecord(printRecord(draft, proof, volumes))
    return this.mutate(state => {
      const prior = state.items.find(item => item.run === record.run)
      if (!prior) state.items.unshift(record)
      state.items.length = Math.min(state.items.length, rackLimit)
      state.active = record.run
      return prior ?? record
    })
  }

  // Publish one submission that admits both paired columns together.
  // Admission and record validation happen BEFORE the storage mutation, so a
  // held set leaves the rack (and its currently hung original) untouched.
  async publishSet(draft, readings, volumes) {
    const record = readSetRecord(printSetRecord(draft, readings, volumes))
    return this.mutate(state => {
      const prior = state.items.find(item => item.run === record.run)
      if (!prior) state.items.unshift(record)
      state.items.length = Math.min(state.items.length, rackLimit)
      state.active = record.run
      return prior ?? record
    })
  }

  async publishBundle(draft, readings, volumes) {
    return this.publishSet(draft, readings, volumes)
  }

  async activate(run) {
    return this.mutate(state => {
      const record = state.items.find(item => item.run === run)
      if (!record) throw new Error('This impression has left the rack')
      state.active = run
      return record
    })
  }

  current() {
    const state = this.state()
    return state.items.find(item => item.run === state.active) ?? null
  }

  async withdraw(run) {
    return this.mutate(state => {
      const at = state.items.findIndex(item => item.run === run)
      if (at < 0) throw new Error('This impression has already left the rack')
      state.items.splice(at, 1)
      if (state.active === run) state.active = state.items[0]?.run ?? null
      return state.active
    })
  }
}
