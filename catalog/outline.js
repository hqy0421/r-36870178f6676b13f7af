function decodeAxis(data, position, flags, shortBit, positiveBit) {
  const values = []
  let current = 0
  for (const flag of flags) {
    if ((flag & shortBit) !== 0) {
      const size = data.u8(position++)
      current += flag & positiveBit ? size : -size
    } else if ((flag & positiveBit) === 0) {
      current += data.i16(position)
      position += 2
    }
    values.push(current)
  }
  return { values, position }
}

export function readOutline(data) {
  if (!data.size) return []
  const count = data.i16(0)
  if (!count) return []
  if (count < 0) throw new Error('Specimen atlas accepts simple outlines only')
  const ends = []
  for (let i = 0; i < count; i++) {
    const index = data.u16(10 + i * 2)
    if (ends.length && index <= ends.at(-1)) throw new Error('Invalid contour endpoint')
    ends.push(index)
  }
  const instructionAt = 10 + 2 * count
  let position = instructionAt + 2 + data.u16(instructionAt)
  const flags = []
  const pointCount = ends.at(-1) + 1
  while (flags.length < pointCount) {
    const flag = data.u8(position++)
    const repeat = flag & 8 ? data.u8(position++) + 1 : 1
    if (flags.length + repeat > pointCount) throw new Error('Invalid repeat count')
    for (let j = 0; j < repeat; j++) flags.push(flag)
  }
  const x = decodeAxis(data, position, flags, 2, 16)
  const y = decodeAxis(data, x.position, flags, 4, 32)
  const contours = []
  let start = 0
  for (const end of ends) {
    const points = []
    for (let i = start; i <= end; i++) {
      points.push({ x: x.values[i], y: y.values[i], on: Boolean(flags[i] & 1) })
    }
    contours.push(points)
    start = end + 1
  }
  return contours
}

function middle(a, b) {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: true }
}

export function traceOutline(context, contours) {
  context.beginPath()
  for (const points of contours) {
    if (!points.length) continue
    const first = points[0]
    const last = points.at(-1)
    let origin
    let walk
    if (first.on) {
      origin = first
      walk = points.slice(1)
    } else if (last.on) {
      origin = last
      walk = points.slice(0, -1)
    } else {
      origin = middle(last, first)
      walk = points
    }
    context.moveTo(origin.x, origin.y)
    let control = null
    for (const point of [...walk, origin]) {
      if (point.on && control) {
        context.quadraticCurveTo(control.x, control.y, point.x, point.y)
        control = null
      } else if (point.on) {
        context.lineTo(point.x, point.y)
      } else {
        if (control) {
          const between = middle(control, point)
          context.quadraticCurveTo(control.x, control.y, between.x, between.y)
        }
        control = point
      }
    }
    context.closePath()
  }
}
