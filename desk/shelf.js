import { DisplayPress } from '../release/display.js'
import { rackColumns } from '../release/rack.js'
import { screenSpec } from '../edition/formats.js'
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
    // key `${run}#${screen}` -> result returned by DisplayPress.mount
    this.mountResults = new Map()
    this.mountedKey = null
    // Keep note immediately before the mount surface so the mount status is
    // always the previous sibling of '.display-mount'.
    this.root.replaceChildren(this.list, this.details, this.note, this.display)
    this.render()
  }

  columnKey(run, screen) {
    return run + '#' + screen
  }

  async open(run, screen) {
    try {
      const state = this.rack.state()
      const record = state.items.find(item => item.run === run)
      if (!record) throw new Error('Impression no longer on shelf')
      const columns = rackColumns(record)
      const column = screen
        ? columns.find(item => item.screen === screen)
        : columns[0]
      if (!column) throw new Error('That paper column is not part of this impression')
      const sheet = column.record
      const mounted = await this.press.mount(sheet, this.volumes)
      if (!mounted) return
      const key = this.columnKey(run, column.screen)
      this.mountResults.set(key, mounted)
      this.mountedKey = key
      this.display.dataset.mountedRun = run
      this.display.dataset.mountedColumn = column.screen
      await this.rack.activate(run)
      const match = mounted.changedLines.length
        ? 'Line counts changed in ' + mounted.changedLines.join(', ') + '.'
        : 'Line counts match the signed impression.'
      this.note.textContent = column.label + (column.zh ? ' (' + column.zh + ')' : '')
        + ' · ' + mounted.paper.width + '×' + mounted.paper.height + ' px — mounted '
        + mounted.mounted.join(', ') + ' volume' + (mounted.mounted.length === 1 ? '' : 's')
        + '. ' + match
      this.render()
    } catch (error) {
      this.handleError(error)
    }
  }

  openColumn(run, screen) {
    return this.open(run, screen)
  }

  async withdraw(run) {
    try {
      await this.rack.withdraw(run)
      for (const key of [...this.mountResults.keys()]) {
        if (key.startsWith(run + '#')) this.mountResults.delete(key)
      }
      this.mountedKey = null
      delete this.display.dataset.mountedRun
      delete this.display.dataset.mountedColumn
      this.press.clear()
      this.note.textContent = ''
      this.render()
    } catch (error) {
      this.handleError(error)
    }
  }

  columnLineTable(column, key) {
    const signed = new Map((column.record.result.lines ?? []).map(line => [line.id, line.count]))
    const actual = new Map((this.mountResults.get(key)?.lineCounts ?? []).map(line => [line.id, line.count]))
    const ids = [...new Set([...signed.keys(), ...actual.keys()])]
    const rows = ids.map(id => {
      const signedCount = signed.get(id) ?? '—'
      const actualCount = actual.has(id) ? actual.get(id) : '—'
      const row = [id, signedCount, actualCount]
      row[0] = element('span', id)
      return row
    })
    const wrap = table(['Block', 'Signed lines', 'Mounted lines'], rows)
    wrap.dataset.lineTable = column.screen
    return wrap
  }

  columnCard(record, column) {
    const key = this.columnKey(record.run, column.screen)
    const spec = screenSpec(column.screen)
    const card = element('section', '', 'column-card')
    card.dataset.columnCard = column.screen
    const heading = element('h4')
    heading.append(
      document.createTextNode(column.label + ' '),
      element('span', column.zh ? '· ' + column.zh : '', 'column-zh'),
      element('span', ' · ' + spec.width + '×' + spec.height + ' px paper', 'column-size'),
    )
    const mount = command('Mount ' + column.label, () => this.open(record.run, column.screen))
    mount.dataset.columnMount = column.screen
    mount.dataset.run = record.run
    mount.setAttribute('aria-label', 'Mount the ' + column.label + ' paper of ' + record.draft.name)
    if (this.mountedKey === key) {
      card.classList.add('mounted')
      mount.setAttribute('aria-pressed', 'true')
      mount.textContent = 'Mounted ' + column.label
    } else {
      mount.setAttribute('aria-pressed', 'false')
    }
    const volumes = column.record.volumes.map(volume => volume.id).join(', ')
    const actions = element('div', '', 'actions')
    actions.append(mount)
    card.append(
      heading,
      facts([
        ['Measured', readingTime(column.record.measuredAt)],
        ['Shift at print', column.record.result.movement.toFixed(6)],
        ['Signed glyph claims', column.record.result.claims],
        ['Font volumes', volumes],
      ]),
      this.columnLineTable(column, key),
      actions,
    )
    return card
  }

  detailsFor(current) {
    if (!current) {
      this.details.replaceChildren()
      return
    }
    if (current.schema === 2) {
      const cards = element('div', '', 'column-cards')
      for (const column of rackColumns(current)) {
        cards.append(this.columnCard(current, column))
      }
      this.details.replaceChildren(
        element('h3', current.draft.name + ' · print set'),
        facts([
          ['Printed', readingTime(current.printedAt)],
          ['Columns', current.columns.map(sheet => sheet.label).join(' + ')],
          ['Signed glyph claims', current.result.claims],
          ['Font volumes', current.volumes.map(volume => volume.id).join(', ')],
        ]),
        cards,
      )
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

  render() {
    const state = this.rack.state()
    if (!state.items.length) {
      this.list.replaceChildren(element('p', 'The rack is empty. Print a measured edition to hang it here.', 'note'))
      this.details.replaceChildren()
      return
    }
    const rows = state.items.map(record => {
      const columns = rackColumns(record)
      const paperCell = columns.length > 1
        ? element('span', columns.map(column => column.label + ' (' + screenSpec(column.screen).width + 'px)').join(' + '))
        : record.draft.screen
      const actions = element('div', '', 'actions')
      if (record.schema === 2) {
        for (const column of columns) {
          const button = command('Mount ' + column.label, () => this.open(record.run, column.screen))
          button.dataset.columnMount = column.screen
          button.dataset.run = record.run
          button.setAttribute('aria-label', 'Open the ' + column.label + ' column on the rack')
          if (this.mountedKey === this.columnKey(record.run, column.screen)) {
            button.setAttribute('aria-pressed', 'true')
          }
          actions.append(button)
        }
      } else {
        const mount = command('Mount', () => this.open(record.run))
        mount.dataset.columnMount = record.draft.screen ?? ''
        mount.dataset.run = record.run
        actions.append(mount)
      }
      actions.append(command('Withdraw', () => this.withdraw(record.run)))
      return [
        record.draft.name,
        record.draft.language,
        paperCell,
        readingTime(record.printedAt),
        state.active === record.run ? 'current' : 'shelved',
        actions,
      ]
    })
    this.list.replaceChildren(table(['Edition', 'Language', 'Paper', 'Printed', 'Position', 'Actions'], rows))
    this.detailsFor(this.rack.current())
  }
}
