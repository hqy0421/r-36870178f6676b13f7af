import { reviewLineGeometry } from '../evidence/line-review.js'
import { element, facts, selectField, table } from './elements.js'

const phases = [
  { id: 'before', label: 'Initial substitute', color: '#8a784e' },
  { id: 'after', label: 'Delivered type', color: '#2d6958' },
]

function countText(item) {
  return item.full + ' full, ' + item.clipped + ' clipped, ' + item.outside + ' outside'
}

function prepare(canvas, review) {
  const width = Math.min(244, review.width * 0.47)
  const ratio = width / review.width
  const height = Math.ceil(review.height * ratio) + 28
  canvas.style.width = width + 'px'
  canvas.style.height = height + 'px'
  canvas.width = Math.ceil(width * devicePixelRatio)
  canvas.height = Math.ceil(height * devicePixelRatio)
  const ctx = canvas.getContext('2d')
  ctx.scale(devicePixelRatio, devicePixelRatio)
  return { ctx, ratio, width, height }
}

function drawPage(canvas, review, blocks, phase, chosen) {
  const { ctx, ratio, width, height } = prepare(canvas, review)
  ctx.fillStyle = '#fffdf3'
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#ecedde'
  ctx.fillRect(0, 0, width, 24)
  ctx.textBaseline = 'middle'
  ctx.font = '11px system-ui'
  ctx.fillStyle = '#344539'
  ctx.fillText(phase.label, 6, 12)
  ctx.save()
  ctx.translate(0, 25)
  ctx.scale(ratio, ratio)
  ctx.beginPath()
  ctx.rect(0, 0, review.width, review.height)
  ctx.clip()
  ctx.strokeStyle = '#b8b7a7'
  ctx.strokeRect(0, 0, review.width, review.height)
  for (const block of blocks) {
    for (const line of block[phase.id]) {
      const box = line.slice
      if (!box) continue
      ctx.globalAlpha = !chosen || chosen === block.id ? 0.73 : 0.13
      ctx.fillStyle = phase.color
      ctx.fillRect(box.x, box.y + Math.min(3, box.height / 3), box.width, Math.max(1, box.height - 6))
      if (line.visible < 0.999) {
        ctx.strokeStyle = '#a3442f'
        ctx.strokeRect(box.x, box.y, box.width, box.height)
      }
    }
  }
  ctx.restore()
}

function rowsFor(review, chosen) {
  return review.views.filter(block => !chosen || block.id === chosen).flatMap(block => block.samples.map(line => [
    line.block,
    phases.find(phase => phase.id === line.stage).label,
    line.row,
    line.box.x.toFixed(1),
    line.box.y.toFixed(1),
    line.box.width.toFixed(1),
    line.box.height.toFixed(1),
    (line.visible * 100).toFixed(1) + '%',
  ]))
}

export function lineReviewPanel(proof) {
  const review = reviewLineGeometry(proof)
  const control = element('div')
  const canvases = element('div', '', 'line-maps')
  const pages = phases.map(phase => {
    const canvas = element('canvas')
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', phase.label + ' paper geometry')
    canvases.append(canvas)
    return canvas
  })
  const list = element('div')
  const pick = selectField('Inspect text block', [
    { value: '', label: 'Entire paper' },
    ...review.views.map(block => ({ value: block.id, label: block.id + ' · ' + block.role })),
  ], '', draw)
  function draw(chosen) {
    for (const [index, phase] of phases.entries()) {
      drawPage(pages[index], review, review.views, phase, chosen)
    }
    const change = review.views.find(block => block.id === chosen)?.gained
    const summary = change === undefined ? '' : 'Visible line count change: ' + (change > 0 ? '+' : '') + change
    list.replaceChildren(element('p', summary, 'note'), table(
      ['Block', 'Stage', 'Line', 'Left px', 'Top px', 'Width px', 'Height px', 'Visible'], rowsFor(review, chosen),
    ))
  }
  control.append(pick, facts([
    [phases[0].label, countText(review.summary.before)],
    [phases[1].label, countText(review.summary.after)],
  ]), canvases, list)
  draw('')
  return control
}
