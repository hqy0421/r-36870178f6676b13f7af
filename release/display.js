import { FaceDelivery } from '../delivery/faces.js'
import { PaperSurface } from '../evidence/geometry.js'
import { frameAfterPaint } from '../evidence/motion.js'

export class DisplayPress {
  constructor(container) {
    this.container = container
    this.active = null
    this.generation = 0
  }

  clear() {
    this.generation++
    this.active?.dispose()
    this.active = null
    this.container.replaceChildren()
  }

  async mount(record, catalog) {
    const generation = ++this.generation
    const plan = { requests: record.volumes.map(volume => ({
      id: volume.id,
      sample: volume.sample,
      blocks: volume.blocks,
    })) }
    const delivery = new FaceDelivery(document.fonts, location.origin, 'rack-' + crypto.randomUUID())
    let committed = false
    try {
      const tickets = await delivery.fulfill(plan, catalog, 0)
      if (tickets.some(ticket => ticket.status !== 'loaded')) {
        throw new Error('Display volumes could not be mounted')
      }
      if (generation !== this.generation) return null
      const paper = document.createElement('article')
      paper.className = 'paper'
      const surface = new PaperSurface(paper)
      surface.compose(record.draft)
      surface.apply(plan, tickets, record.draft)
      this.container.replaceChildren(paper)
      this.active?.dispose()
      this.active = delivery
      committed = true
      await frameAfterPaint()
      if (generation !== this.generation) return null
      const footprint = surface.footprint()
      const drift = footprint.blocks.filter(block => {
        const prior = record.result.lines.find(item => item.id === block.id)
        return !prior || prior.count !== block.lineCount
      })
      return {
        run: record.run,
        screen: record.draft.screen,
        paper: { width: Math.round(footprint.paper.width), height: Math.round(footprint.paper.height) },
        mounted: tickets.map(ticket => ticket.id),
        changedLines: drift.map(block => block.id),
        blocks: footprint.blocks.length,
        lineCounts: footprint.blocks.map(block => ({
          id: block.id,
          count: block.lineCount,
          visibleLines: block.visibleLines,
        })),
      }
    } finally {
      if (!committed) delivery.dispose()
    }
  }
}
