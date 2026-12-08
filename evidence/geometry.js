import { blockStyle, screenSpec, substituteSpec } from '../edition/formats.js'
import { activeBlocks } from '../edition/document.js'
import { orderFamilies } from '../edition/demand.js'

export function boxOf(rect) {
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    right: rect.right,
    bottom: rect.bottom,
  }
}

export function overlap(a, b) {
  const left = Math.max(a.x, b.x)
  const top = Math.max(a.y, b.y)
  const right = Math.min(a.right, b.right)
  const bottom = Math.min(a.bottom, b.bottom)
  if (right <= left || bottom <= top) return null
  return { x: left, y: top, right, bottom, width: right - left, height: bottom - top }
}

export function measureLines(element) {
  const range = document.createRange()
  range.selectNodeContents(element)
  const rows = []
  for (const rect of range.getClientRects()) {
    if (!rect.width || !rect.height) continue
    const previous = rows.at(-1)
    if (previous && Math.abs(previous.y - rect.y) < 0.5) {
      previous.x = Math.min(previous.x, rect.x)
      previous.right = Math.max(previous.right, rect.right)
      previous.width = previous.right - previous.x
      previous.bottom = Math.max(previous.bottom, rect.bottom)
      previous.height = previous.bottom - previous.y
    } else {
      rows.push(boxOf(rect))
    }
  }
  return rows
}

export class PaperSurface {
  constructor(element) {
    this.element = element
    this.nodes = new Map()
  }

  compose(draft) {
    const screen = screenSpec(draft.screen)
    const substitute = substituteSpec(draft.substitute)
    const paper = this.element
    Object.assign(paper.style, {
      width: screen.width + 'px',
      height: screen.height + 'px',
      padding: screen.padding + 'px',
      fontFamily: substitute.stack,
    })
    paper.lang = draft.language
    paper.dataset.screen = draft.screen
    paper.dataset.paperWidth = String(screen.width)
    paper.dataset.paperHeight = String(screen.height)
    this.nodes.clear()
    const sheet = document.createDocumentFragment()
    for (const block of activeBlocks(draft)) {
      const paragraph = document.createElement('p')
      paragraph.dataset.block = block.id
      paragraph.dataset.role = block.role
      paragraph.lang = block.language
      paragraph.textContent = block.text
      Object.assign(paragraph.style, blockStyle(block.role, draft.scale))
      sheet.append(paragraph)
      this.nodes.set(block.id, paragraph)
    }
    paper.replaceChildren(sheet)
  }

  apply(plan, tickets, draft) {
    const substitute = substituteSpec(draft.substitute).stack
    for (const [id, element] of this.nodes) {
      element.style.fontFamily = orderFamilies(plan.requests, tickets, id, substitute)
    }
  }

  footprint() {
    const paper = boxOf(this.element.getBoundingClientRect())
    const blocks = []
    for (const [id, element] of this.nodes) {
      const box = boxOf(element.getBoundingClientRect())
      const lines = measureLines(element)
      const visibleLines = lines.filter(line => overlap(line, paper))
      blocks.push({
        id,
        box,
        visible: visibleLines.length > 0,
        lineCount: lines.length,
        visibleLines: visibleLines.length,
        lines,
        family: getComputedStyle(element).fontFamily,
      })
    }
    return { paper, blocks, at: performance.now() }
  }
}

export function layoutDelta(before, after) {
  const previous = new Map(before.blocks.map(block => [block.id, block]))
  return after.blocks.map(block => {
    const from = previous.get(block.id)
    const initialY = from ? from.box.y - before.paper.y : null
    const finalY = block.box.y - after.paper.y
    return {
      id: block.id,
      from: initialY,
      to: finalY,
      dy: from ? finalY - initialY : null,
      linesBefore: from?.lineCount ?? 0,
      linesAfter: block.lineCount,
      entered: block.visible && !from?.visible,
      left: Boolean(from?.visible && !block.visible),
      dh: from ? block.box.height - from.box.height : null,
    }
  })
}
