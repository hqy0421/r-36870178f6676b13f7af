import { overlap } from './geometry.js'

function onPaper(rect, paper) {
  return {
    x: rect.x - paper.x,
    y: rect.y - paper.y,
    right: rect.right - paper.x,
    bottom: rect.bottom - paper.y,
    width: rect.width,
    height: rect.height,
  }
}

function sampleRow(block, stage, row, rect, paper) {
  const visible = overlap(rect, paper)
  return {
    block,
    stage,
    row,
    box: onPaper(rect, paper),
    slice: visible ? onPaper(visible, paper) : null,
    visible: visible ? (visible.width * visible.height) / (rect.width * rect.height) : 0,
  }
}

export function reviewLineGeometry(proof) {
  const blocks = new Map(proof.draft.blocks.map(item => [item.id, {
    id: item.id,
    role: item.role,
    before: [],
    after: [],
  }]))
  for (const stage of ['before', 'after']) {
    const footprint = proof[stage]
    for (const block of footprint.blocks) {
      const entry = blocks.get(block.id)
      for (const [index, rect] of block.lines.entries()) {
        entry[stage].push(sampleRow(block.id, stage, index + 1, rect, footprint.paper))
      }
    }
  }
  const views = [...blocks.values()].map(block => ({
    ...block,
    gained: block.after.filter(line => line.visible > 0).length - block.before.filter(line => line.visible > 0).length,
    samples: [...block.before, ...block.after],
  }))
  return {
    width: proof.after.paper.width,
    height: proof.after.paper.height,
    views,
    summary: {
      before: countClips(views.flatMap(block => block.before)),
      after: countClips(views.flatMap(block => block.after)),
    },
  }
}

function countClips(lines) {
  const result = { full: 0, clipped: 0, outside: 0 }
  for (const line of lines) {
    if (line.visible >= 0.999) result.full++
    else if (line.visible > 0) result.clipped++
    else result.outside++
  }
  return result
}
