function readSegments(table, glyphCount) {
  const end = table.u16(2)
  const body = table.slice(0, end)
  const count = body.u16(6) / 2
  if (!Number.isInteger(count) || count < 1) {
    throw new Error('Invalid cmap segment count')
  }
  const last = 14
  const first = last + 2 * count + 2
  const delta = first + 2 * count
  const range = delta + 2 * count
  const entries = new Map()
  let previous = -1
  for (let i = 0; i < count; i++) {
    const low = body.u16(first + i * 2)
    const high = body.u16(last + i * 2)
    if (low <= previous || high < low) {
      throw new Error('Unordered cmap segment')
    }
    previous = high
    const shift = body.i16(delta + i * 2)
    const word = range + i * 2
    const offset = body.u16(word)
    for (let cp = low; cp <= high && cp !== 65535; cp++) {
      let id = cp
      if (offset !== 0) {
        id = body.u16(word + offset + (cp - low) * 2)
        if (!id) continue
      }
      id = (id + shift) & 65535
      if (id >= glyphCount) {
        throw new Error('cmap points outside glyph directory')
      }
      if (id > 0) entries.set(cp, id)
    }
  }
  return entries
}

function readGroups(table, glyphCount) {
  const body = table.slice(0, table.u32(4))
  const count = body.u32(12)
  const entries = new Map()
  let previous = -1
  for (let i = 0; i < count; i++) {
    const offset = 16 + i * 12
    const first = body.u32(offset)
    const last = body.u32(offset + 4)
    const glyph = body.u32(offset + 8)
    if (first <= previous || first > last || last > 0x10ffff || glyph + last - first >= glyphCount) {
      throw new Error('Invalid Unicode cmap group')
    }
    previous = last
    for (let cp = first; cp <= last; cp++) {
      const id = glyph + cp - first
      if (id) entries.set(cp, id)
    }
  }
  return entries
}

export function unicodeMap(table, glyphCount) {
  let chosen = null
  let priority = -1
  for (let i = 0; i < table.u16(2); i++) {
    const at = 4 + 8 * i
    const platform = table.u16(at)
    const encoding = table.u16(at + 2)
    if (platform !== 0 && !(platform === 3 && [1, 10].includes(encoding))) continue
    const sub = table.slice(table.u32(at + 4))
    const format = sub.u16(0)
    const rank = format === 12 ? 2 : format === 4 ? 1 : -1
    if (rank > priority) {
      priority = rank
      chosen = sub
    }
  }
  if (!chosen) throw new Error('No supported Unicode cmap')
  return priority === 2 ? readGroups(chosen, glyphCount) : readSegments(chosen, glyphCount)
}

export function characterRuns(points) {
  const sorted = [...new Set(points)].sort((a, b) => a - b)
  const runs = []
  for (const point of sorted) {
    const last = runs.at(-1)
    if (last && point === last.end + 1) {
      last.end = point
    } else {
      runs.push({ start: point, end: point })
    }
  }
  return runs
}

export function codeLabel(point) {
  return 'U+' + point.toString(16).toUpperCase().padStart(4, '0')
}

export function unicodeDescriptor(points) {
  return characterRuns(points).map(({ start, end }) => {
    const prefix = codeLabel(start)
    if (start === end) return prefix
    return prefix + '-' + end.toString(16).toUpperCase()
  }).join(', ')
}
