export class FontBytes {
  constructor(bytes, start = 0, size = bytes.byteLength - start) {
    if (!Number.isInteger(start) || !Number.isInteger(size) || start < 0 || size < 0 || start + size > bytes.byteLength) {
      throw new RangeError('Font table extends past its container')
    }
    this.bytes = bytes
    this.start = start
    this.size = size
    this.view = new DataView(bytes.buffer, bytes.byteOffset + start, size)
  }

  slice(offset, length = this.size - offset) {
    if (offset < 0 || offset + length > this.size) {
      throw new RangeError('Invalid table slice')
    }
    return new FontBytes(this.bytes, this.start + offset, length)
  }

  u8(offset) {
    return this.view.getUint8(offset)
  }

  u16(offset) {
    return this.view.getUint16(offset)
  }

  i16(offset) {
    return this.view.getInt16(offset)
  }

  u32(offset) {
    return this.view.getUint32(offset)
  }

  tag(offset) {
    return String.fromCharCode(...this.data(offset, 4))
  }

  data(offset, length) {
    const part = this.slice(offset, length)
    return this.bytes.subarray(part.start, part.start + part.size)
  }
}

export function readDirectory(bytes) {
  const file = new FontBytes(bytes)
  if (file.u32(0) !== 0x10000) {
    throw new Error('Expected a TrueType outline font')
  }
  const count = file.u16(4)
  const tables = new Map()
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16
    const name = file.tag(at)
    if (tables.has(name)) {
      throw new Error('Duplicate font table ' + name)
    }
    tables.set(name, file.slice(file.u32(at + 8), file.u32(at + 12)))
  }
  for (const name of ['head', 'maxp', 'cmap', 'glyf', 'loca', 'hhea', 'hmtx', 'name']) {
    if (!tables.has(name)) {
      throw new Error('Missing font table ' + name)
    }
  }
  return tables
}

export function readNames(table) {
  const count = table.u16(2)
  const base = table.u16(4)
  const fields = new Map()
  for (let i = 0; i < count; i++) {
    const at = 6 + 12 * i
    const platform = table.u16(at)
    const language = table.u16(at + 4)
    const id = table.u16(at + 6)
    if (platform !== 3 && platform !== 0 && platform !== 1) {
      continue
    }
    const bytes = table.data(base + table.u16(at + 10), table.u16(at + 8))
    const rank = platform === 3 && language === 0x409 ? 3 : platform === 1 ? 1 : 2
    if ((fields.get(id)?.rank ?? 0) >= rank) {
      continue
    }
    const codec = platform === 1 ? 'macintosh' : 'utf-16be'
    const value = new TextDecoder(codec).decode(bytes).replaceAll('\u0000', '').trim()
    fields.set(id, { rank, value })
  }
  return {
    family: fields.get(1)?.value ?? '',
    style: fields.get(2)?.value ?? '',
    identifier: fields.get(3)?.value ?? '',
    full: fields.get(4)?.value ?? '',
    version: fields.get(5)?.value ?? '',
    license: fields.get(13)?.value ?? '',
  }
}
