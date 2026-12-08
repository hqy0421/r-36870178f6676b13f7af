function eventDetail(event, start) {
  return { ...event, time: Math.max(0, event.time - start) }
}

export function buildTimeline(proof) {
  const start = proof.log[0].at
  const end = Math.max(proof.after.at, ...proof.samples.map(sample => sample.end))
  const marks = []
  for (const stage of proof.log) {
    marks.push(eventDetail({
      lane: 'composition',
      name: stage.stage,
      time: stage.at,
      title: 'Composition · ' + stage.stage,
    }, start))
  }
  for (const event of proof.setEvents) {
    if (!event.families.length) continue
    marks.push(eventDetail({
      lane: 'fonts',
      name: event.type,
      time: event.time,
      title: 'FontFaceSet · ' + event.type,
      families: event.families,
    }, start))
  }
  for (const shift of proof.movement.records) {
    marks.push(eventDetail({
      lane: 'layout',
      name: shift.owned ? 'paper shift' : 'other shift',
      time: shift.time,
      title: 'LayoutShift · ' + shift.value.toFixed(6),
      shift,
    }, start))
  }
  const requests = proof.samples.map(sample => ({
    ...sample,
    lane: 'resources',
    title: sample.volume + ' · HTTP ' + (sample.responseStatus || 'cached'),
    time: Math.max(0, sample.start - start),
    finish: Math.max(0, sample.end - start),
  }))
  return {
    duration: Math.max(1, end - start),
    marks: marks.sort((a, b) => a.time - b.time),
    requests,
  }
}

export function chartIntervals(requests) {
  const ends = []
  const intervals = []
  for (const request of requests.slice().sort((a, b) => a.time - b.time)) {
    let row = ends.findIndex(end => end <= request.time)
    if (row < 0) row = ends.length
    ends[row] = request.finish
    intervals.push({ ...request, row })
  }
  return { height: Math.max(ends.length, 1), intervals }
}

export function timeTicks(duration, maximum) {
  if (!Number.isFinite(duration) || duration <= 0 || maximum < 1) return []
  const spacing = duration / maximum
  const base = 10 ** Math.floor(Math.log10(spacing))
  const step = [1, 2, 5, 10].map(value => value * base).find(value => value >= spacing)
  const ticks = []
  for (let at = 0; at <= duration; at += step) ticks.push(at)
  return ticks
}
