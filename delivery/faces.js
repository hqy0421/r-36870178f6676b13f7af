function ticketView(ticket) {
  return {
    id: ticket.id,
    family: ticket.family,
    url: ticket.url,
    sample: ticket.sample,
    status: ticket.status,
    created: ticket.created,
    settled: ticket.settled,
    checked: ticket.checked,
    member: ticket.member,
    error: ticket.error,
  }
}

export class FaceDelivery {
  constructor(fonts, origin, token) {
    this.fonts = fonts
    this.origin = origin
    this.token = token
    this.tickets = new Map()
    this.disposed = false
    this.events = []
    this.onEvent = event => {
      const faces = Array.from(event.fontfaces ?? [])
      const ours = faces.filter(face => [...this.tickets.values()].some(ticket => ticket.face === face))
      this.events.push({
        type: event.type,
        time: performance.now(),
        setStatus: this.fonts.status,
        families: ours.map(face => face.family),
      })
    }
    for (const type of ['loading', 'loadingdone', 'loadingerror']) {
      fonts.addEventListener(type, this.onEvent)
    }
  }

  async load(request, volume, delay) {
    if (this.disposed) throw new Error('Font delivery closed')
    const family = 'FW-' + this.token + '-' + volume.id
    const url = new URL(volume.url, this.origin)
    url.searchParams.set('run', this.token)
    url.searchParams.set('delay', String(delay))
    const face = new FontFace(family, 'url("' + url.href + '") format("truetype")', {
      unicodeRange: volume.range,
      display: 'swap',
      weight: '400',
    })
    const ticket = {
      id: volume.id,
      family,
      url: url.href,
      sample: request.sample,
      face,
      status: 'pending',
      created: performance.now(),
      settled: null,
      member: false,
      checked: false,
      error: '',
    }
    this.tickets.set(volume.id, ticket)
    this.fonts.add(face)
    try {
      const matches = await this.fonts.load('32px "' + family + '"', request.sample)
      ticket.member = matches.includes(face) && this.fonts.has(face)
      ticket.checked = this.fonts.check('32px "' + family + '"', request.sample)
      ticket.status = ticket.member && ticket.checked ? face.status : 'unavailable'
    } catch (error) {
      ticket.error = error.message
      ticket.status = 'error'
    }
    ticket.settled = performance.now()
    return ticketView(ticket)
  }

  async fulfill(plan, catalog, delay) {
    const volumes = new Map(catalog.map(volume => [volume.id, volume]))
    return Promise.all(plan.requests.map(request => {
      const volume = volumes.get(request.id)
      if (!volume) throw new Error('Uncatalogued request ' + request.id)
      return this.load(request, volume, delay)
    }))
  }

  dispose() {
    this.disposed = true
    for (const type of ['loading', 'loadingdone', 'loadingerror']) {
      this.fonts.removeEventListener(type, this.onEvent)
    }
    for (const ticket of this.tickets.values()) {
      this.fonts.delete(ticket.face)
    }
  }
}
