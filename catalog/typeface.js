import { readDirectory, readNames } from './binary.js'
import { unicodeMap, unicodeDescriptor } from './charmap.js'
import { readOutline } from './outline.js'

export class Typeface {
  constructor(bytes) {
    this.tables = readDirectory(bytes)
    const head = this.tables.get('head')
    const hhea = this.tables.get('hhea')
    this.units = head.u16(18)
    this.glyphCount = this.tables.get('maxp').u16(4)
    this.metricCount = hhea.u16(34)
    this.longLocations = head.i16(50)
    if (head.u32(12) !== 0x5f0f3cf5 || this.units < 16 || this.units > 16384) {
      throw new Error('Invalid TrueType header')
    }
    if (![0, 1].includes(this.longLocations) || this.metricCount > this.glyphCount || !this.metricCount) {
      throw new Error('Invalid font metrics')
    }
    this.names = readNames(this.tables.get('name'))
    this.ascent = hhea.i16(4)
    this.descent = hhea.i16(6)
    this.lineGap = hhea.i16(8)
    this.bounds = {
      left: head.i16(36),
      bottom: head.i16(38),
      right: head.i16(40),
      top: head.i16(42),
    }
    this.mapping = unicodeMap(this.tables.get('cmap'), this.glyphCount)
    this.outlines = new Map()
  }

  glyphIndex(code) {
    return this.mapping.get(code) ?? 0
  }

  metrics(id) {
    if (!Number.isInteger(id) || id < 0 || id >= this.glyphCount) {
      throw new RangeError('Glyph index outside font')
    }
    const metrics = this.tables.get('hmtx')
    const base = Math.min(this.metricCount - 1, id)
    const tail = Math.max(0, id - base)
    return {
      advance: metrics.u16(4 * base),
      bearing: metrics.i16(4 * base + 2 + 2 * tail),
    }
  }

  outline(id) {
    if (this.outlines.has(id)) return this.outlines.get(id)
    this.metrics(id)
    const locations = this.tables.get('loca')
    const offsetAt = n => this.longLocations ? locations.u32(n * 4) : 2 * locations.u16(n * 2)
    const first = offsetAt(id)
    const length = offsetAt(id + 1) - first
    const outline = readOutline(this.tables.get('glyf').slice(first, length))
    this.outlines.set(id, outline)
    return outline
  }

  describe() {
    const points = [...this.mapping.keys()]
    return {
      names: this.names,
      points,
      range: unicodeDescriptor(points),
      units: this.units,
      ascent: this.ascent,
      descent: this.descent,
      lineGap: this.lineGap,
      bounds: this.bounds,
      glyphs: this.glyphCount,
      advances: points.map(cp => this.metrics(this.glyphIndex(cp)).advance),
    }
  }
}
