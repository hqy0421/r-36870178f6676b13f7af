function number(value) {
  return Number.isFinite(value) ? value : null
}

function elapsed(end, start) {
  if (!Number.isFinite(end) || !Number.isFinite(start) || end < start) return null
  return end - start
}

export function resourceSample(entry) {
  return {
    url: entry.name,
    initiator: entry.initiatorType,
    start: entry.startTime,
    end: entry.responseEnd,
    duration: entry.duration,
    queued: elapsed(entry.requestStart, entry.fetchStart),
    waiting: elapsed(entry.responseStart, entry.requestStart),
    receiving: elapsed(entry.responseEnd, entry.responseStart),
    transfer: number(entry.transferSize),
    encoded: number(entry.encodedBodySize),
    decoded: number(entry.decodedBodySize),
    protocol: entry.nextHopProtocol || '',
    responseStatus: number(entry.responseStatus),
    deliveryType: entry.deliveryType || '',
    hold: [...(entry.serverTiming ?? [])].find(metric => metric.name === 'hold')?.duration ?? null,
  }
}

export class ResourceLedger {
  constructor() {
    this.byKey = new Map()
    this.observer = new PerformanceObserver(list => this.ingest(list.getEntries()))
    this.observer.observe({ type: 'resource', buffered: true })
  }

  ingest(entries) {
    for (const entry of entries) {
      const url = new URL(entry.name, location.origin)
      if (url.origin !== location.origin || !url.pathname.startsWith('/fonts/')) continue
      const key = entry.name + '|' + entry.startTime + '|' + entry.responseEnd
      this.byKey.set(key, resourceSample(entry))
    }
  }

  match(tickets) {
    this.ingest(this.observer.takeRecords())
    this.ingest(performance.getEntriesByType('resource'))
    const urls = new Map(tickets.map(ticket => [ticket.url, ticket.id]))
    return [...this.byKey.values()]
      .filter(sample => urls.has(sample.url))
      .map(sample => ({ volume: urls.get(sample.url), ...sample }))
      .sort((a, b) => a.start - b.start)
  }

  stop() {
    this.observer.disconnect()
  }
}

export function summarizeNetwork(samples) {
  const transfers = samples.map(row => row.transfer)
  const complete = transfers.every(Number.isFinite)
  const first = samples.length ? Math.min(...samples.map(row => row.start)) : null
  const last = samples.length ? Math.max(...samples.map(row => row.end)) : null
  const endpoints = samples.flatMap(row => [
    { time: row.start, delta: 1 },
    { time: row.end, delta: -1 },
  ]).sort((a, b) => a.time - b.time || b.delta - a.delta)
  let inflight = 0
  let peak = 0
  let busy = 0
  let previous = first
  for (const endpoint of endpoints) {
    if (inflight > 0) busy += endpoint.time - previous
    inflight += endpoint.delta
    peak = Math.max(peak, inflight)
    previous = endpoint.time
  }
  return {
    count: samples.length,
    transferred: complete ? transfers.reduce((total, size) => total + size, 0) : null,
    decoded: samples.reduce((total, row) => total + (row.decoded ?? 0), 0),
    cached: samples.filter(row => row.transfer === 0 && row.decoded > 0).length,
    first,
    last,
    span: samples.length ? last - first : 0,
    busy,
    peak,
  }
}
