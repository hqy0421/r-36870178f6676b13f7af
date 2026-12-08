export function inkCharacters(text) {
  const characters = []
  const seen = new Set()
  for (const character of text) {
    if (/\s/u.test(character) || seen.has(character)) continue
    seen.add(character)
    characters.push(character)
  }
  return characters
}

export function chooseVolumes(blocks, footprint, volumes) {
  const coverage = new Map(volumes.map(volume => [volume.id, new Set(volume.points)]))
  const byId = new Map(footprint.blocks.map(block => [block.id, block]))
  const requests = new Map()
  const claims = []
  for (const block of blocks) {
    if (!block.branded || !byId.get(block.id)?.visible) continue
    for (const character of inkCharacters(block.text)) {
      const point = character.codePointAt(0)
      const volume = volumes.find(item => coverage.get(item.id).has(point))
      claims.push({
        block: block.id,
        character,
        point,
        volume: volume?.id ?? null,
      })
      if (!volume) continue
      if (!requests.has(volume.id)) {
        requests.set(volume.id, { id: volume.id, blocks: new Set(), characters: new Set() })
      }
      const request = requests.get(volume.id)
      request.blocks.add(block.id)
      request.characters.add(character)
    }
  }
  return {
    claims,
    requests: [...requests.values()].map(request => ({
      id: request.id,
      blocks: [...request.blocks],
      sample: [...request.characters].join(''),
    })),
    missing: claims.filter(claim => claim.volume === null),
  }
}

export function reconcileFootprint(plan, current) {
  const originals = new Set(plan.claims.map(claim => claim.block + '/' + claim.point))
  const changes = []
  for (const claim of current.claims) {
    if (!originals.has(claim.block + '/' + claim.point)) {
      changes.push({ ...claim, reason: 'entered-view' })
    }
  }
  return changes
}

export function orderFamilies(requests, tickets, blockId, substitute) {
  const families = []
  for (const request of requests) {
    if (!request.blocks.includes(blockId)) continue
    const ticket = tickets.find(item => item.id === request.id)
    if (ticket?.status === 'loaded') families.push('"' + ticket.family + '"')
  }
  return [...families, substitute].join(', ')
}
