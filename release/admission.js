import { draftKey } from '../edition/document.js'

export function judgeEdition(draft, proof) {
  const reasons = []
  function block(code, detail, target = '') {
    reasons.push({ code, detail, target })
  }
  if (!proof || proof.schema !== 1) {
    block('unmeasured', 'Measure the edition on the paper surface first.')
    return { allowed: false, reasons, run: null }
  }
  if (draftKey(draft) !== proof.key) {
    block('stale-copy', 'The measured layout belongs to another draft.')
    return { allowed: false, reasons, run: proof.run }
  }
  if (!proof.frameBefore.complete || !proof.frameAfter.complete) {
    block('cropped-screen', 'The whole paper must fit inside the visible browser viewport.')
  }
  if (!proof.movement.supported || !Number.isFinite(proof.movement.value)) {
    block('no-motion-evidence', 'The browser did not provide layout-shift observation.')
  } else if (proof.movement.value > draft.budget) {
    block('shift-budget', 'Owned layout shifts exceeded the edition allowance.')
  }
  const tickets = new Map(proof.tickets.map(ticket => [ticket.id, ticket]))
  const requested = new Set(proof.finalPlan.claims.map(claim => claim.volume).filter(Boolean))
  for (const id of requested) {
    const ticket = tickets.get(id)
    if (!ticket || !ticket.checked || !ticket.member || ticket.status !== 'loaded') {
      block('face-unready', 'The selected volume has no usable FontFaceSet member.', id)
      continue
    }
    const received = proof.samples.some(sample => sample.url === ticket.url && sample.decoded > 0)
    if (!received) block('unobserved-face', 'No matching resource timing with decoded bytes.', id)
  }
  const marks = new Map(proof.ink.map(row => [row.block + '/' + row.point, row]))
  for (const claim of proof.finalPlan.claims) {
    const target = claim.block + ' · ' + claim.character
    if (!claim.volume) {
      block('unmapped', 'The catalogue has no display glyph for this character.', target)
      continue
    }
    const mark = marks.get(claim.block + '/' + claim.point)
    if (!mark?.available || mark.volume !== claim.volume) {
      block('missing-ink', 'The painted stack did not resolve to the assigned specimen.', target)
    }
  }
  if (!proof.finalPlan.claims.length) {
    block('empty-display', 'The screen contains no visible specimen text.')
  }
  return { allowed: !reasons.length, reasons, run: proof.run }
}

export function gateSummary(result) {
  const counts = new Map()
  for (const reason of result.reasons) {
    let group = counts.get(reason.code)
    if (!group) {
      group = { code: reason.code, detail: reason.detail, count: 0, targets: [] }
      counts.set(reason.code, group)
    }
    group.count++
    if (reason.target) group.targets.push(reason.target)
  }
  return [...counts.values()]
}

export function printRecord(draft, proof, volumes) {
  const verdict = judgeEdition(draft, proof)
  if (!verdict.allowed) {
    throw new Error('Print held: ' + verdict.reasons[0].detail)
  }
  const entries = proof.plan.requests.map(request => {
    const volume = volumes.find(item => item.id === request.id)
    if (!volume) throw new Error('Catalogue entry removed before print')
    return {
      id: volume.id,
      range: volume.range,
      url: volume.url,
      digest: volume.digest,
      sample: request.sample,
      blocks: request.blocks.slice(),
    }
  })
  return {
    schema: 1,
    run: proof.run,
    printedAt: new Date().toISOString(),
    measuredAt: proof.measuredAt,
    draft: structuredClone(draft),
    volumes: entries,
    result: {
      movement: proof.movement.value,
      claims: proof.finalPlan.claims.length,
      transferred: proof.network.transferred,
      requests: proof.network.count,
      lines: proof.after.blocks.map(block => ({ id: block.id, count: block.lineCount })),
    },
  }
}
