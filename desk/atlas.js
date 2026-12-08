import { codeLabel } from '../catalog/charmap.js'
import { traceOutline } from '../catalog/outline.js'
import { bytes, command, element, facts, getJSON, selectField } from './elements.js'
import { volumeReview } from './volume-review.js'

function drawSpecimen(canvas, glyph) {
  const scale = Math.min(220 / glyph.units, 224 / glyph.metrics.advance)
  const context = canvas.getContext('2d')
  const originX = 36
  const baseline = 204
  context.clearRect(0, 0, canvas.width, canvas.height)
  context.save()
  context.translate(originX, baseline)
  context.scale(scale, -scale)
  context.lineWidth = 1 / scale
  context.strokeStyle = '#b9b7a5'
  context.setLineDash([4 / scale, 5 / scale])
  for (const y of [0, glyph.ascent, glyph.descent]) {
    context.beginPath()
    context.moveTo(-16 / scale, y)
    context.lineTo((canvas.width - originX) / scale, y)
    context.stroke()
  }
  for (const x of [0, glyph.metrics.advance]) {
    context.beginPath()
    context.moveTo(x, glyph.descent)
    context.lineTo(x, glyph.ascent)
    context.stroke()
  }
  traceOutline(context, glyph.contours)
  context.fillStyle = '#213d35'
  context.fill()
  context.restore()
}

export class Atlas {
  constructor(root, volumes) {
    this.root = root
    this.volumes = volumes
    this.current = volumes[0]
    this.point = this.current.points[0]
    this.sequence = 0
    this.cache = new Map()
    this.page = element('div', '', 'atlas-page')
    this.meta = element('div')
    this.pad = element('div', '', 'glyph-pad')
    this.reading = element('div', '', 'glyph-reading')
    this.canvas = element('canvas')
    this.canvas.width = 306
    this.canvas.height = 250
    this.canvas.setAttribute('role', 'img')
    this.page.append(this.canvas, this.reading)
    this.pick = selectField('Bound volume', volumes.map(volume => ({
      value: volume.id,
      label: volume.label,
    })), this.current.id, id => {
      this.current = volumes.find(item => item.id === id)
      this.point = this.current.points[0]
      this.render()
    })
    this.root.replaceChildren(this.pick, this.meta, this.pad, this.page)
    this.render()
  }

  render() {
    const volume = this.current
    const info = facts([
      ['Family', volume.names.full],
      ['Script', volume.script],
      ['Mapped characters', volume.points.length],
      ['File size', bytes(volume.fileBytes)],
      ['Units per EM', volume.units],
      ['Ascender / descender', volume.ascent + ' / ' + volume.descent],
    ])
    const license = element('p', volume.names.license, 'note')
    const spans = volume.spans.map(range => range.first === range.last
      ? range.first : range.first + '–' + range.last)
    this.meta.replaceChildren(info, element('p', spans.join(' · '), 'code'), license, volumeReview(volume, this.volumes))
    this.pad.replaceChildren()
    for (const point of volume.points) {
      const button = command(String.fromCodePoint(point), () => {
        this.point = point
        this.read()
      })
      button.title = codeLabel(point)
      button.dataset.point = String(point)
      this.pad.append(button)
    }
    this.read()
  }

  async read() {
    const sequence = ++this.sequence
    const point = this.point
    const key = this.current.id + '/' + point
    for (const button of this.pad.children) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.point) === point))
    }
    try {
      if (!this.cache.has(key)) this.cache.set(key, await getJSON('/api/glyph/' + key))
      if (sequence !== this.sequence) return
      const glyph = this.cache.get(key)
      drawSpecimen(this.canvas, glyph)
      this.canvas.setAttribute('aria-label', 'Outline for ' + glyph.label)
      this.reading.replaceChildren(element('h3', glyph.label), facts([
        ['Glyph index', glyph.glyph],
        ['Advance', glyph.metrics.advance],
        ['Left bearing', glyph.metrics.bearing],
        ['Contours', glyph.contours.length],
        ['Outline width', glyph.bounds ? glyph.bounds.right - glyph.bounds.left : 0],
        ['Outline height', glyph.bounds ? glyph.bounds.top - glyph.bounds.bottom : 0],
      ]))
    } catch (error) {
      if (sequence === this.sequence) this.reading.textContent = error.message
    }
  }
}
