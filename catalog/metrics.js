export function advanceProfile(advances) {
  if (!advances.length) return { min: 0, max: 0, mean: 0, median: 0, groups: [] }
  const ordered = advances.slice().sort((a, b) => a - b)
  const groups = []
  for (const advance of ordered) {
    const current = groups.at(-1)
    if (current?.advance === advance) current.count++
    else groups.push({ advance, count: 1 })
  }
  const middle = Math.floor(ordered.length / 2)
  const median = ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2
  return {
    min: ordered[0],
    max: ordered.at(-1),
    mean: ordered.reduce((sum, value) => sum + value, 0) / ordered.length,
    median,
    groups,
  }
}

export function overlapRows(volumes) {
  const chars = new Map()
  for (const volume of volumes) {
    for (const [index, cp] of volume.points.entries()) {
      if (!chars.has(cp)) chars.set(cp, [])
      chars.get(cp).push({
        id: volume.id,
        label: volume.label,
        advance: volume.advances[index],
        em: volume.advances[index] / volume.units,
      })
    }
  }
  return [...chars].filter(([, memberships]) => memberships.length > 1).map(([cp, memberships]) => {
    const widths = memberships.map(row => row.em)
    return {
      cp,
      memberships,
      gap: Math.max(...widths) - Math.min(...widths),
    }
  }).sort((a, b) => b.gap - a.gap || a.cp - b.cp)
}
