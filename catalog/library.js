import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { Typeface } from './typeface.js'
import { codeLabel, characterRuns } from './charmap.js'

const collection = [
  { id: 'latin', label: 'Latin capitals', script: 'Latn', language: 'en' },
  { id: 'greek', label: 'Greek capitals', script: 'Grek', language: 'el' },
  { id: 'figures', label: 'Gallery figures', script: 'Zyyy', language: 'und' },
]

export async function openLibrary(root) {
  const entries = new Map()
  for (const record of collection) {
    const bytes = await readFile(join(root, 'assets', record.id + '.ttf'))
    const font = new Typeface(bytes)
    const details = font.describe()
    const digest = createHash('sha256').update(bytes).digest('hex')
    const ranges = characterRuns(details.points)
    const info = {
      ...record,
      ...details,
      digest,
      fileBytes: bytes.length,
      url: '/fonts/' + record.id + '.ttf',
      spans: ranges.map(span => ({
        first: codeLabel(span.start),
        last: codeLabel(span.end),
        count: span.end - span.start + 1,
      })),
    }
    entries.set(record.id, { bytes, font, info })
  }
  return new VolumeLibrary(entries)
}

export class VolumeLibrary {
  constructor(entries) {
    this.entries = entries
  }

  catalog() {
    return [...this.entries.values()].map(entry => entry.info)
  }

  file(id) {
    const entry = this.entries.get(id)
    if (!entry) return null
    return { bytes: entry.bytes, digest: entry.info.digest }
  }

  specimen(id, point) {
    const entry = this.entries.get(id)
    if (!entry || !Number.isInteger(point)) return null
    const { font } = entry
    const glyph = font.glyphIndex(point)
    if (!glyph) return null
    const contours = font.outline(glyph)
    const coordinates = contours.flat()
    const box = coordinates.reduce((bounds, item) => ({
      left: Math.min(bounds.left, item.x),
      right: Math.max(bounds.right, item.x),
      bottom: Math.min(bounds.bottom, item.y),
      top: Math.max(bounds.top, item.y),
    }), { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity })
    return {
      id,
      point,
      label: codeLabel(point),
      glyph,
      units: font.units,
      ascent: font.ascent,
      descent: font.descent,
      metrics: font.metrics(glyph),
      bounds: coordinates.length ? box : null,
      contours,
    }
  }
}
