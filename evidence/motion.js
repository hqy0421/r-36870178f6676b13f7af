import { boxOf, overlap } from './geometry.js'

function sourceSample(source, paper) {
  const element = source.node?.nodeType === 3 ? source.node.parentElement : source.node
  const owned = element === paper || Boolean(element && paper.contains(element))
  const block = owned ? element?.closest?.('[data-block]')?.dataset.block ?? null : null
  return {
    owned,
    block,
    previous: boxOf(source.previousRect),
    current: boxOf(source.currentRect),
  }
}

export function shiftRecord(entry, paper) {
  const sources = [...(entry.sources ?? [])].map(source => sourceSample(source, paper))
  return {
    time: entry.startTime,
    value: entry.value,
    recentInput: entry.hadRecentInput,
    sources,
    owned: sources.some(source => source.owned),
  }
}

export class MotionWindow {
  constructor(paper) {
    this.paper = paper
    this.records = []
    this.supported = PerformanceObserver.supportedEntryTypes.includes('layout-shift')
    if (this.supported) {
      this.observer = new PerformanceObserver(list => this.append(list.getEntries()))
      this.observer.observe({ type: 'layout-shift', buffered: false })
    }
    this.start = performance.now()
  }

  append(entries) {
    for (const entry of entries) {
      if (entry.startTime >= this.start) this.records.push(shiftRecord(entry, this.paper))
    }
  }

  close(endTime) {
    if (this.observer) {
      this.append(this.observer.takeRecords())
      this.observer.disconnect()
    }
    const rows = this.records.filter(row => row.time <= endTime)
    const selected = rows.filter(row => row.owned)
    return {
      supported: this.supported,
      start: this.start,
      end: endTime,
      records: rows,
      counted: selected.length,
      value: selected.reduce((total, row) => total + row.value, 0),
      largest: selected.reduce((max, row) => Math.max(max, row.value), 0),
    }
  }
}

export function frameAfterPaint() {
  return new Promise(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(time => resolve(time)))
  })
}

export function viewportWitness(element) {
  const rect = boxOf(element.getBoundingClientRect())
  const viewport = { x: 0, y: 0, right: innerWidth, bottom: innerHeight }
  const visible = overlap(rect, viewport)
  const ratio = visible && rect.width && rect.height
    ? visible.width * visible.height / (rect.width * rect.height)
    : 0
  return {
    width: innerWidth,
    height: innerHeight,
    ratio,
    scale: devicePixelRatio,
    visibility: document.visibilityState,
    complete: ratio > 0.999 && document.visibilityState === 'visible',
  }
}
