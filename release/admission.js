import { draftKey, normalizeDraft } from '../edition/document.js'
import { printSetScreens, screenSpec } from '../edition/formats.js'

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

// ---- One submission, both paper columns (柜签 label + 票签 ticket) ----

function readingEntry(item, screen) {
  if (!item) return null
  if (item.proof) {
    return {
      screen: item.screen ?? item.proof?.draft?.screen ?? screen,
      draft: item.draft ?? item.proof.draft,
      proof: item.proof,
    }
  }
  // A bare measured proof is accepted as a column reading.
  if (item.schema === 1 && item.after && item.finalPlan) {
    return { screen: item.draft?.screen ?? screen, draft: item.draft, proof: item }
  }
  return null
}

// Accepts an ordered array of proofs or { screen, draft, proof } wrappers,
// a Map keyed by screen, or a plain { label: proof, ticket: proof } object.
export function normalizeReadings(readings) {
  const byScreen = new Map()
  const put = (screen, entry) => {
    const resolved = readingEntry(entry, screen)
    if (resolved?.screen) byScreen.set(resolved.screen, resolved)
  }
  if (readings instanceof Map) {
    for (const [screen, entry] of readings) put(screen, entry)
  } else if (Array.isArray(readings)) {
    for (const entry of readings) {
      const screen = entry?.screen ?? entry?.proof?.draft?.screen ?? entry?.draft?.screen
      put(screen, entry)
    }
  } else if (readings && typeof readings === 'object') {
    for (const [screen, entry] of Object.entries(readings)) put(screen, entry)
  }
  return byScreen
}

export function columnDraftFor(baseDraft, screen) {
  return normalizeDraft({ ...baseDraft, screen })
}

// Judge every column of one print set against its own measured proof.
// The set is allowed only when BOTH columns pass; every reason carries
// the screen (column) that produced it.
export function judgePrintSet(baseDraft, readings) {
  const byScreen = normalizeReadings(readings)
  const columns = printSetScreens.map(screen => {
    const spec = screenSpec(screen)
    const entry = byScreen.get(screen) ?? null
    const draft = entry?.draft ?? columnDraftFor(baseDraft, screen)
    const proof = entry?.proof ?? null
    const verdict = proof
      ? judgeEdition(draft, proof)
      : {
          allowed: false,
          run: null,
          reasons: [{
            code: 'unmeasured-column',
            detail: 'The ' + spec.label + ' layout has not been measured in this submission.',
            target: '',
          }],
        }
    return {
      screen,
      label: spec.label,
      zh: spec.zh ?? '',
      width: spec.width,
      height: spec.height,
      draft,
      proof,
      run: proof?.run ?? null,
      allowed: Boolean(verdict.allowed),
      verdict,
      reasons: verdict.reasons.map(reason => ({ ...reason, screen })),
    }
  })
  return {
    schema: 2,
    allowed: columns.every(column => column.allowed),
    columns,
    reasons: columns.flatMap(column => column.reasons),
  }
}

export const judgeSet = judgePrintSet

function describeSetHold(setVerdict) {
  const parts = setVerdict.columns
    .filter(column => !column.allowed)
    .map(column => {
      const reason = column.reasons[0]
      const target = reason?.target ? ' ' + reason.target : ''
      return column.label + ' (' + column.screen + '): ' + (reason?.detail ?? 'column not admitted') + target
    })
  return 'Print held: ' + parts.join('; ')
}

function sheetRecord(column, printedAt, volumes) {
  const proof = column.proof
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
    screen: column.screen,
    label: column.label,
    zh: column.zh,
    width: column.width,
    height: column.height,
    printedAt,
    measuredAt: proof.measuredAt,
    draft: structuredClone(column.draft),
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

// Build the persisted schema-2 impression for one dual-column submission.
// Throws 'Print held: …' (with the set verdict attached) when any column fails.
export function printSetRecord(baseDraft, readings, volumes, options = {}) {
  const setVerdict = judgePrintSet(baseDraft, readings)
  if (!setVerdict.allowed) {
    const error = new Error(describeSetHold(setVerdict))
    error.verdict = setVerdict
    throw error
  }
  const printedAt = new Date().toISOString()
  const columns = setVerdict.columns.map(column => sheetRecord(column, printedAt, volumes))
  const mergedVolumes = []
  const seenVolumes = new Set()
  for (const sheet of columns) {
    for (const volume of sheet.volumes) {
      if (seenVolumes.has(volume.id)) continue
      seenVolumes.add(volume.id)
      mergedVolumes.push(volume)
    }
  }
  return {
    schema: 2,
    kind: 'print-set',
    run: options.run ?? (globalThis.crypto?.randomUUID?.() ?? 'print-set-' + Date.now()),
    printedAt,
    measuredAt: columns[0]?.measuredAt ?? printedAt,
    draft: structuredClone(normalizeDraft(baseDraft)),
    columns,
    volumes: mergedVolumes,
    result: {
      kind: 'print-set',
      movement: Math.max(...columns.map(sheet => sheet.result.movement)),
      claims: columns.reduce((total, sheet) => total + sheet.result.claims, 0),
      transferred: columns.reduce((total, sheet) => total + sheet.result.transferred, 0),
      requests: columns.reduce((total, sheet) => total + sheet.result.requests, 0),
      lines: columns.flatMap(sheet => sheet.result.lines.map(line => ({ ...line, screen: sheet.screen }))),
      columns: columns.map(sheet => ({
        screen: sheet.screen,
        movement: sheet.result.movement,
        claims: sheet.result.claims,
        transferred: sheet.result.transferred,
        requests: sheet.result.requests,
        lines: sheet.result.lines,
      })),
    },
  }
}

export const printBundleRecord = printSetRecord
