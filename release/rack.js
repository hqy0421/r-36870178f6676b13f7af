import { normalizeDraft } from '../edition/document.js'
import { printRecord } from './admission.js'

const storageKey = 'fontwindow.print-rack.v1'
const rackLimit = 12

function emptyRack() {
  return { version: 1, active: null, items: [] }
}

function readRecord(record) {
  if (record?.schema !== 1 || typeof record.run !== 'string' || !record.run.length) {
    throw new Error('Unrecognised impression record')
  }
  if (!Number.isFinite(Date.parse(record.printedAt)) || !Number.isFinite(Date.parse(record.measuredAt))) {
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
    const record = readRecord(printRecord(draft, proof, volumes))
    return this.mutate(state => {
      const prior = state.items.find(item => item.run === record.run)
      if (!prior) state.items.unshift(record)
      state.items.length = Math.min(state.items.length, rackLimit)
      state.active = record.run
      return prior ?? record
    })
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
