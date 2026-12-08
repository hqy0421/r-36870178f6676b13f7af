import { formatOptions, roleSpec } from '../edition/formats.js'
import { activeBlocks } from '../edition/document.js'
import { field, element, selectField, decimalField, command } from './elements.js'
import { copyReview } from './copy-review.js'

export class EditionEditor {
  constructor(root, desk, editions, volumes) {
    this.root = root
    this.desk = desk
    this.editions = editions
    this.volumes = volumes
    this.options = formatOptions()
    this.selected = desk.current.blocks[0].id
    this.controls = element('fieldset', '', 'editor-fields')
    this.edit = element('div', '', 'copy-controls')
    this.root.replaceChildren(this.controls)
    this.render()
  }

  lock(locked) {
    this.controls.disabled = locked
  }

  render() {
    const draft = this.desk.current
    const source = selectField('Specimen edition', this.editions.map(item => ({
      label: item.name,
      value: item.id,
    })), draft.id, id => {
      const edition = this.editions.find(item => item.id === id)
      this.selected = edition.blocks[0].id
      this.desk.replace(edition)
      this.render()
    })
    const settings = element('div', '', 'settings')
    for (const [key, title] of [
      ['language', 'Copy language'],
      ['screen', 'Paper format'],
      ['substitute', 'Initial substitute'],
    ]) {
      settings.append(selectField(title, this.options[key], draft[key], value => {
        this.desk.configure({ [key]: value })
      }))
    }
    settings.append(
      decimalField('Type scale', draft.scale, 0.7, 1.6, 0.05, scale => this.desk.configure({ scale })),
      decimalField('Shift allowance', draft.budget, 0, 1, 'any', budget => this.desk.configure({ budget })),
      decimalField('Delivery hold (ms)', draft.delay, 0, 900, 1, delay => this.desk.configure({ delay })),
    )
    const copy = element('details', '', 'copy-editor')
    copy.open = Boolean(this.controls.querySelector('.copy-editor')?.open)
    copy.append(element('summary', 'Edit copy and reading order'), this.edit)
    this.controls.replaceChildren(source, settings, copy)
    this.renderCopy()
  }

  renderCopy() {
    const draft = this.desk.current
    const blocks = activeBlocks(draft)
    const selected = blocks.find(block => block.id === this.selected) ?? blocks[0]
    this.selected = selected.id
    const blockChoice = selectField('Text block', blocks.map((block, i) => ({
      value: block.id,
      label: (i + 1) + '. ' + block.id,
    })), selected.id, value => {
      this.selected = value
      this.renderCopy()
    })
    const area = element('textarea')
    area.value = selected.text
    area.rows = 3
    area.maxLength = 1200
    let role = selected.role
    const roleChoice = selectField('Type role', this.options.role, role, value => { role = value })
    const save = command('Apply copy', () => {
      this.desk.editBlock(selected.id, draft.language, area.value, role)
    })
    const move = direction => {
      this.desk.moveBlock(selected.id, direction)
      this.renderCopy()
    }
    const earlier = command('Move earlier', () => move(-1))
    const later = command('Move later', () => move(1))
    earlier.disabled = selected === blocks[0]
    later.disabled = selected === blocks.at(-1)
    const actions = element('div', '', 'actions')
    actions.append(save, earlier, later)
    this.edit.replaceChildren(
      blockChoice,
      roleChoice,
      field('Copy · ' + draft.language, area),
      actions,
      copyReview(area, this.volumes, () => roleSpec(role).ink === 'display'),
    )
  }
}
