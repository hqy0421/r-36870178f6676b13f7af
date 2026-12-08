import { buildTimeline, chartIntervals, timeTicks } from '../evidence/timeline.js'
import { bytes, element, facts, ms, selectField } from './elements.js'

const palette = {
  composition: '#4f583f',
  fonts: '#237167',
  layout: '#a4432a',
  resources: '#405f90',
}
const margin = 113
const tail = 24
const band = 31
const track = 21
const heading = 31

function layout(width, timeline) {
  const requests = chartIntervals(timeline.requests)
  const height = heading + 3 * band + track * requests.height + 26
  const horizontal = time => margin + (width - margin - tail) * time / timeline.duration
  const lanes = {
    composition: { y: heading + 14, label: 'Composition' },
    fonts: { y: heading + band + 14, label: 'FontFaceSet' },
    layout: { y: heading + 2 * band + 14, label: 'Layout shift' },
    resources: { y: heading + 3 * band + 11, label: 'Requests' },
  }
  return { height, horizontal, lanes, requests }
}

function drawScale(ctx, data, width, duration) {
  ctx.fillStyle = '#55614f'
  ctx.strokeStyle = '#dddccc'
  ctx.font = '11px system-ui'
  ctx.textBaseline = 'middle'
  for (const tick of timeTicks(duration, Math.max(2, Math.floor((width - margin) / 70)))) {
    const x = data.horizontal(tick)
    ctx.beginPath()
    ctx.moveTo(x, heading - 4)
    ctx.lineTo(x, data.height - 14)
    ctx.stroke()
    ctx.fillText(Math.round(tick) + ' ms', x, 15)
  }
  for (const [key, lane] of Object.entries(data.lanes)) {
    ctx.fillStyle = palette[key]
    ctx.fillText(lane.label, 10, lane.y)
    ctx.strokeStyle = '#efeee1'
    ctx.beginPath()
    ctx.moveTo(margin, lane.y)
    ctx.lineTo(width - tail, lane.y)
    ctx.stroke()
  }
}

function drawMark(ctx, mark, data, chosen) {
  const x = data.horizontal(mark.time)
  const y = data.lanes[mark.lane].y
  const radius = chosen ? 7 : 4.5
  ctx.beginPath()
  ctx.arc(x, y, radius, 0, Math.PI * 2)
  ctx.fillStyle = palette[mark.lane]
  ctx.fill()
  if (chosen) {
    ctx.strokeStyle = '#22322a'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.lineWidth = 1
  }
  return { x: x - 7, y: y - 9, right: x + 7, bottom: y + 9 }
}

function drawRequest(ctx, row, data, chosen, width) {
  const first = data.horizontal(row.time)
  const last = Math.min(width - tail + 5, Math.max(data.horizontal(row.finish), first + 5))
  const center = data.lanes.resources.y + row.row * track
  const height = chosen ? 11 : 7
  ctx.fillStyle = palette.resources
  ctx.fillRect(first, center - height / 2, last - first, height)
  if (chosen) {
    ctx.strokeStyle = '#22322a'
    ctx.strokeRect(first - 1, center - height / 2 - 1, last - first + 2, height + 2)
  }
  return { x: first - 3, y: center - 8, right: last + 3, bottom: center + 8 }
}

function readingFacts(item) {
  if (!item) return []
  const out = [['Event', item.title], ['From start', ms(item.time)]]
  if (item.lane === 'resources') {
    out.push(['Response ended', ms(item.finish)], ['Wire', bytes(item.transfer)])
    out.push(['Server hold', ms(item.hold)], ['Waiting', ms(item.waiting)])
  }
  if (item.lane === 'layout') {
    const blocks = [...new Set(item.shift.sources.map(source => source.block).filter(Boolean))]
    out.push(['Reported sources', blocks.join(', ') || 'No paper blocks'])
    out.push(['Recent input', item.shift.recentInput ? 'Yes' : 'No'])
  }
  if (item.families) {
    out.push(['Faces', item.families.map(name => name.split('-').at(-1)).join(', ')])
  }
  return out
}

export function timelineView(proof) {
  const timeline = buildTimeline(proof)
  const root = element('div')
  const canvas = element('canvas', '', 'trace-chart')
  canvas.setAttribute('aria-hidden', 'true')
  const status = element('div', '', 'trace-note')
  status.setAttribute('aria-live', 'polite')
  const named = [...timeline.marks, ...timeline.requests].map((item, index) => ({
    ...item,
    key: String(index),
  }))
  timeline.marks = named.filter(item => item.lane !== 'resources')
  timeline.requests = named.filter(item => item.lane === 'resources')
  const sorted = named.slice().sort((a, b) => a.time - b.time)
  const items = new Map(named.map(item => [item.key, item]))
  let selected = sorted[0]?.key
  let hits = []
  let observer

  function draw() {
    const width = Math.max(330, Math.floor(root.clientWidth))
    const data = layout(width, timeline)
    const zoom = devicePixelRatio || 1
    canvas.width = Math.ceil(width * zoom)
    canvas.height = Math.ceil(data.height * zoom)
    canvas.style.height = data.height + 'px'
    const ctx = canvas.getContext('2d')
    ctx.scale(zoom, zoom)
    drawScale(ctx, data, width, timeline.duration)
    hits = timeline.marks.map(mark => ({
      key: mark.key,
      box: drawMark(ctx, mark, data, mark.key === selected),
    }))
    for (const row of data.requests.intervals) {
      const box = drawRequest(ctx, row, data, row.key === selected, width)
      hits.push({ key: row.key, box })
    }
  }

  function select(key) {
    selected = key
    status.replaceChildren(facts(readingFacts(items.get(key))))
    draw()
  }

  const picker = selectField('Timeline event', sorted.map(item => ({
    value: item.key,
    label: ms(item.time) + ' · ' + item.title,
  })), selected, select)
  const control = picker.querySelector('select')
  canvas.addEventListener('click', event => {
    const bounds = canvas.getBoundingClientRect()
    const x = (event.clientX - bounds.left) * canvas.width / devicePixelRatio / bounds.width
    const y = event.clientY - bounds.top
    const item = hits.findLast(({ box }) => x >= box.x && x <= box.right && y >= box.y && y <= box.bottom)
    if (item) {
      control.value = item.key
      select(item.key)
    }
  })
  root.append(canvas, picker, status)
  status.replaceChildren(facts(readingFacts(items.get(selected))))
  return {
    root,
    draw,
    dispose: () => observer?.disconnect(),
    start() {
      observer = new ResizeObserver(draw)
      observer.observe(root)
    },
  }
}
