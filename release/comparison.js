function shiftIndex(proof) {
  const rows = new Map()
  for (const record of proof.movement.records) {
    if (!record.owned) continue
    const blocks = new Set(record.sources.filter(source => source.owned).map(source => source.block))
    for (const id of blocks) {
      const row = rows.get(id) ?? { count: 0, max: 0 }
      row.count++
      row.max = Math.max(row.max, record.value)
      rows.set(id, row)
    }
  }
  return rows
}

function glyphIndex(proof) {
  const blocks = new Map()
  for (const row of proof.ink) {
    if (!blocks.has(row.block)) blocks.set(row.block, { available: [], missing: [] })
    const result = blocks.get(row.block)
    result[row.available ? 'available' : 'missing'].push(row.character)
  }
  return blocks
}

export function describeBlocks(proof) {
  const motion = shiftIndex(proof)
  const glyphs = glyphIndex(proof)
  const deltas = new Map(proof.delta.map(row => [row.id, row]))
  return proof.after.blocks.map(block => {
    const delta = deltas.get(block.id)
    return {
      id: block.id,
      visible: block.visible,
      lines: block.lineCount,
      visibleLines: block.visibleLines,
      before: delta.linesBefore,
      dy: delta.dy,
      heightChange: delta.dh,
      entered: delta.entered,
      left: delta.left,
      shifts: motion.get(block.id)?.count ?? 0,
      maxShift: motion.get(block.id)?.max ?? 0,
      available: glyphs.get(block.id)?.available.join('') ?? '',
      missing: glyphs.get(block.id)?.missing.join('') ?? '',
    }
  })
}

function requestIndex(proof) {
  const rows = new Map()
  for (const sample of proof.samples) {
    const item = rows.get(sample.volume) ?? {
      id: sample.volume,
      requests: 0,
      transferred: 0,
      start: Infinity,
      end: -Infinity,
    }
    item.requests++
    item.transferred += sample.transfer ?? 0
    item.start = Math.min(item.start, sample.start)
    item.end = Math.max(item.end, sample.end)
    rows.set(sample.volume, item)
  }
  return rows
}

export function compareProofs(old, next) {
  const baseline = new Map(describeBlocks(old).map(row => [row.id, row]))
  const candidate = new Map(describeBlocks(next).map(row => [row.id, row]))
  const blocks = []
  for (const id of new Set([...baseline.keys(), ...candidate.keys()])) {
    const from = baseline.get(id)
    const to = candidate.get(id)
    blocks.push({
      id,
      presence: !from ? 'added' : !to ? 'removed' : 'both',
      lineChange: from && to ? to.lines - from.lines : null,
      missingBefore: from?.missing ?? '',
      missingAfter: to?.missing ?? '',
      visibleBefore: from?.visible ?? false,
      visibleAfter: to?.visible ?? false,
    })
  }
  const first = requestIndex(old)
  const second = requestIndex(next)
  const volumes = []
  for (const id of new Set([...first.keys(), ...second.keys()])) {
    const a = first.get(id)
    const b = second.get(id)
    volumes.push({
      id,
      countChange: (b?.requests ?? 0) - (a?.requests ?? 0),
      byteChange: (b?.transferred ?? 0) - (a?.transferred ?? 0),
      spanBefore: a ? a.end - a.start : null,
      spanAfter: b ? b.end - b.start : null,
    })
  }
  return {
    from: old.run,
    to: next.run,
    sameEdition: old.draft.id === next.draft.id,
    languageBefore: old.draft.language,
    languageAfter: next.draft.language,
    shiftChange: next.movement.value - old.movement.value,
    blocks,
    volumes,
  }
}

export class ReadingTray {
  constructor(limit = 6) {
    if (!Number.isInteger(limit) || limit < 2) throw new RangeError('Reading tray holds at least two readings')
    this.limit = limit
    this.proofs = []
    this.pinned = null
  }

  keep(proof) {
    this.proofs = [proof, ...this.proofs.filter(item => item.run !== proof.run)]
    while (this.proofs.length > this.limit) {
      let drop = this.proofs.length - 1
      if (this.proofs[drop].run === this.pinned) drop--
      this.proofs.splice(drop, 1)
    }
  }

  pin(run) {
    if (run && !this.proofs.some(proof => proof.run === run)) throw new Error('Reading expired')
    this.pinned = run || null
  }

  comparison(proof) {
    const previous = this.proofs.find(item => item.run === this.pinned)
    if (!previous || previous.run === proof.run) return null
    return compareProofs(previous, proof)
  }
}
