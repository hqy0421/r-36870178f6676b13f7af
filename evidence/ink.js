function raster(character, family, size) {
  const canvas = document.createElement('canvas')
  const side = Math.max(96, Math.ceil(size * 3))
  canvas.width = side
  canvas.height = side
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('A canvas context is required for ink readings')
  context.font = size + 'px ' + family
  context.fillStyle = '#000'
  context.textBaseline = 'alphabetic'
  const baseline = Math.round(side * 0.65)
  const origin = Math.round(side * 0.2)
  const width = context.measureText(character).width
  context.fillText(character, origin, baseline)
  const rgba = context.getImageData(0, 0, side, side).data
  const pixels = new Uint8Array(side * side)
  let count = 0
  let xMin = side
  let xMax = -1
  let yMin = side
  let yMax = -1
  for (let i = 0; i < pixels.length; i++) {
    const alpha = rgba[i * 4 + 3]
    pixels[i] = alpha
    if (!alpha) continue
    count++
    const x = i % side
    const y = Math.floor(i / side)
    xMin = Math.min(x, xMin)
    xMax = Math.max(x, xMax)
    yMin = Math.min(y, yMin)
    yMax = Math.max(y, yMax)
  }
  return {
    pixels,
    width,
    count,
    box: count ? { left: xMin - origin, top: yMin - baseline, width: xMax - xMin + 1, height: yMax - yMin + 1 } : null,
  }
}

function sameMark(left, right) {
  if (left.count !== right.count || Math.abs(left.width - right.width) > 0.02) return false
  if (left.pixels.length !== right.pixels.length) return false
  return left.pixels.every((value, i) => value === right.pixels[i])
}

export class InkReader {
  constructor(surface, substitute) {
    this.surface = surface
    this.substitute = substitute
    this.cache = new Map()
  }

  mark(character, family, size) {
    const key = JSON.stringify([character, family, size])
    if (!this.cache.has(key)) this.cache.set(key, raster(character, family, size))
    return this.cache.get(key)
  }

  read(claims, tickets) {
    const rows = []
    for (const claim of claims) {
      const node = this.surface.nodes.get(claim.block)
      const style = getComputedStyle(node)
      const size = parseFloat(style.fontSize)
      const selected = this.mark(claim.character, style.fontFamily, size)
      const fallback = this.mark(claim.character, this.substitute, size)
      const ticket = tickets.find(item => item.id === claim.volume)
      let match = false
      if (ticket?.member && ticket.checked && ticket.status === 'loaded') {
        const reference = this.mark(claim.character, '"' + ticket.family + '", ' + this.substitute, size)
        match = sameMark(reference, selected)
      }
      const distinct = !sameMark(fallback, selected)
      rows.push({
        ...claim,
        family: style.fontFamily,
        width: selected.width,
        fallbackWidth: fallback.width,
        inkPixels: selected.count,
        bounds: selected.box,
        distinct,
        match,
        available: Boolean(match && distinct && selected.count),
      })
    }
    this.cache.clear()
    return rows
  }
}
