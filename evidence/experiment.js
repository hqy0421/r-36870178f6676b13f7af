import { activeBlocks, draftKey, normalizeDraft } from '../edition/document.js'
import { substituteSpec } from '../edition/formats.js'
import { chooseVolumes, reconcileFootprint } from '../edition/demand.js'
import { FaceDelivery } from '../delivery/faces.js'
import { layoutDelta } from './geometry.js'
import { InkReader } from './ink.js'
import { ResourceLedger, summarizeNetwork } from './network.js'
import { MotionWindow, frameAfterPaint, viewportWitness } from './motion.js'

export class Experiment {
  constructor(surface, volumes) {
    this.surface = surface
    this.volumes = volumes
    this.delivery = null
    this.running = false
    this.last = null
  }

  reset() {
    if (this.running) throw new Error('Wait for the current measurement')
    this.delivery?.dispose()
    this.delivery = null
    this.last = null
  }

  async measure(input) {
    this.reset()
    this.running = true
    let resources
    let motion
    try {
      const draft = normalizeDraft(input)
      const run = crypto.randomUUID()
      const log = []
      const stamp = stage => log.push({ stage, at: performance.now() })
      stamp('compose')
      this.surface.compose(draft)
      this.surface.element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
      await frameAfterPaint()
      const frameBefore = viewportWitness(this.surface.element)
      const before = this.surface.footprint()
      const blocks = activeBlocks(draft)
      const plan = chooseVolumes(blocks, before, this.volumes)
      resources = new ResourceLedger()
      motion = new MotionWindow(this.surface.element)
      this.delivery = new FaceDelivery(document.fonts, location.origin, run)
      stamp('request')
      const tickets = await this.delivery.fulfill(plan, this.volumes, draft.delay)
      stamp('attach')
      this.surface.apply(plan, tickets, draft)
      await document.fonts.ready
      await frameAfterPaint()
      await frameAfterPaint()
      stamp('read')
      const frameAfter = viewportWitness(this.surface.element)
      const after = this.surface.footprint()
      const movement = motion.close(after.at)
      motion = null
      const finalPlan = chooseVolumes(blocks, after, this.volumes)
      const reader = new InkReader(this.surface, substituteSpec(draft.substitute).stack)
      const ink = reader.read(finalPlan.claims, tickets)
      const samples = resources.match(tickets)
      const proof = {
        schema: 1,
        run,
        measuredAt: new Date().toISOString(),
        draft,
        key: draftKey(draft),
        frameBefore,
        frameAfter,
        plan,
        finalPlan,
        entered: reconcileFootprint(plan, finalPlan),
        tickets,
        setEvents: this.delivery.events.slice(),
        before,
        after,
        delta: layoutDelta(before, after),
        movement,
        ink,
        samples,
        network: summarizeNetwork(samples),
        log,
      }
      this.last = proof
      return proof
    } catch (error) {
      this.delivery?.dispose()
      this.delivery = null
      throw error
    } finally {
      resources?.stop()
      motion?.close(performance.now())
      this.running = false
    }
  }
}
