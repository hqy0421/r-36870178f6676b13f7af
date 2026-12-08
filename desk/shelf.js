import { DisplayPress } from '../release/display.js'
import { bytes, command, element, facts, readingTime, table } from './elements.js'

export class ShelfPanel {
  constructor(root, rack, volumes, handleError) {
    this.root = root
    this.rack = rack
    this.volumes = volumes
    this.handleError = handleError
    this.list = element('div')
    this.details = element('div')
    this.display = element('div', '', 'display-mount')
    this.note = element('p', '', 'note')
    this.press = new DisplayPress(this.display)
    this.root.replaceChildren(this.list, this.details, this.note, this.display)
    this.render()
  }

  async open(run) {
    try {
      const state = this.rack.state()
      const record = state.items.find(item => item.run === run)
      if (!record) throw new Error('Impression no longer on shelf')
      const mounted = await this.press.mount(record, this.volumes)
      if (!mounted) return
      await this.rack.activate(run)
      this.note.textContent = 'Mounted ' + mounted.mounted.join(', ') + '. ' + (mounted.changedLines.length
        ? 'Line counts changed in ' + mounted.changedLines.join(', ') + '.'
        : 'Line counts match the signed impression.')
      this.render()
    } catch (error) {
      this.handleError(error)
    }
  }

  async withdraw(run) {
    try {
      await this.rack.withdraw(run)
      this.press.clear()
      this.note.textContent = ''
      this.render()
    } catch (error) {
      this.handleError(error)
    }
  }

  render() {
    const state = this.rack.state()
    if (!state.items.length) {
      this.list.replaceChildren(element('p', 'The rack is empty. Print a measured edition to hang it here.', 'note'))
      this.details.replaceChildren()
      return
    }
    const rows = state.items.map(record => {
      const actions = element('div', '', 'actions')
      actions.append(
        command('Mount', () => this.open(record.run)),
        command('Withdraw', () => this.withdraw(record.run)),
      )
      return [
        record.draft.name,
        record.draft.language,
        record.draft.screen,
        readingTime(record.printedAt),
        state.active === record.run ? 'current' : 'shelved',
        actions,
      ]
    })
    this.list.replaceChildren(table(['Edition', 'Language', 'Paper', 'Printed', 'Position', 'Actions'], rows))
    const current = this.rack.current()
    if (!current) {
      this.details.replaceChildren()
      return
    }
    this.details.replaceChildren(element('h3', current.draft.name), facts([
      ['Measured', readingTime(current.measuredAt)],
      ['Shift at print', current.result.movement.toFixed(6)],
      ['Transfer at print', bytes(current.result.transferred)],
      ['Signed glyph claims', current.result.claims],
      ['Mounted volume list', current.volumes.map(volume => volume.id).join(', ')],
    ]))
  }
}
