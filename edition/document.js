import { languages, screenSpec, roleSpec, substituteSpec } from './formats.js'

function bounded(value, min, max, name) {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(name + ' must be between ' + min + ' and ' + max)
  }
  return value
}

function textField(value, max, name) {
  if (typeof value !== 'string' || value.length > max) {
    throw new Error('Invalid ' + name)
  }
  return value
}

function identifier(value) {
  if (typeof value !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(value)) {
    throw new Error('Invalid block or edition key')
  }
  return value
}

export function normalizeDraft(input) {
  if (!input || !Array.isArray(input.blocks) || !input.blocks.length || input.blocks.length > 32) {
    throw new Error('An edition needs 1 to 32 blocks')
  }
  if (!Object.hasOwn(languages, input.language)) throw new Error('Unsupported edition language')
  screenSpec(input.screen)
  substituteSpec(input.substitute)
  if (!Number.isInteger(input.delay)) throw new Error('Delivery delay must use whole milliseconds')
  const seen = new Set()
  const blocks = input.blocks.map(block => {
    const id = identifier(block.id)
    if (seen.has(id)) throw new Error('Repeated block key ' + id)
    seen.add(id)
    roleSpec(block.role)
    const copy = {}
    for (const lang of Object.keys(languages)) {
      copy[lang] = textField(block.copy?.[lang], 1200, 'copy for ' + lang)
    }
    return { id, role: block.role, copy }
  })
  return {
    id: identifier(input.id),
    name: textField(input.name, 80, 'edition name'),
    language: input.language,
    screen: input.screen,
    substitute: input.substitute,
    scale: bounded(input.scale, 0.7, 1.6, 'Type scale'),
    budget: bounded(input.budget, 0, 1, 'Shift allowance'),
    delay: bounded(input.delay, 0, 900, 'Delivery delay'),
    blocks,
  }
}

export function draftKey(draft) {
  return JSON.stringify(normalizeDraft(draft))
}

export function activeBlocks(draft) {
  return draft.blocks.map(block => ({
    id: block.id,
    role: block.role,
    text: block.copy[draft.language],
    language: draft.language,
    branded: roleSpec(block.role).ink === 'display',
  }))
}

export class ComposingDesk {
  constructor(draft) {
    this.version = 0
    this.listeners = new Set()
    this.replace(draft)
  }

  get current() {
    return structuredClone(this.draft)
  }

  replace(next) {
    const draft = normalizeDraft(next)
    const key = draftKey(draft)
    if (key === this.key) return this.current
    this.draft = draft
    this.key = key
    this.version++
    for (const listener of this.listeners) listener(this.current, this.version)
    return this.current
  }

  configure(fields) {
    return this.replace({ ...this.draft, ...fields })
  }

  editBlock(id, language, text, role) {
    if (!Object.hasOwn(languages, language)) throw new Error('Unknown copy language')
    const next = this.current
    const block = next.blocks.find(item => item.id === id)
    if (!block) throw new Error('Unknown block ' + id)
    block.copy[language] = text
    block.role = role
    return this.replace(next)
  }

  moveBlock(id, step) {
    const next = this.current
    const from = next.blocks.findIndex(block => block.id === id)
    if (from < 0) throw new Error('Unknown block ' + id)
    const to = from + Math.sign(step)
    if (to < 0 || to >= next.blocks.length || from === to) return next
    const [block] = next.blocks.splice(from, 1)
    next.blocks.splice(to, 0, block)
    return this.replace(next)
  }

  subscribe(listener) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
}
