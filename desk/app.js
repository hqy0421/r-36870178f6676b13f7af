import { ComposingDesk } from '../edition/document.js'
import { PaperSurface } from '../evidence/geometry.js'
import { Experiment } from '../evidence/experiment.js'
import { judgeEdition } from '../release/admission.js'
import { PrintRack } from '../release/rack.js'
import { ReadingTray } from '../release/comparison.js'
import { EditionEditor } from './editor.js'
import { Atlas } from './atlas.js'
import { ReadingPanel } from './reading.js'
import { ShelfPanel } from './shelf.js'
import { getJSON, reportError } from './elements.js'

function bindViews() {
  const buttons = [...document.querySelectorAll('[data-open]')]
  const views = [...document.querySelectorAll('[data-view]')]
  function open(id) {
    for (const view of views) view.hidden = view.dataset.view !== id
    for (const button of buttons) {
      const selected = button.dataset.open === id
      button.setAttribute('aria-current', selected ? 'page' : 'false')
    }
  }
  for (const button of buttons) button.addEventListener('click', () => open(button.dataset.open))
  open('compose')
  return open
}

export async function openWorkbench() {
  const [volumes, editions] = await Promise.all([getJSON('/api/catalog'), getJSON('/api/editions')])
  const desk = new ComposingDesk(editions[0])
  const surface = new PaperSurface(document.querySelector('#paper'))
  const experiment = new Experiment(surface, volumes)
  const tray = new ReadingTray()
  const rack = new PrintRack(localStorage)
  const errorBox = document.querySelector('#error')
  const onError = error => reportError(errorBox, error)
  const editor = new EditionEditor(document.querySelector('#editor'), desk, editions, volumes)
  const reading = new ReadingPanel(document.querySelector('#reading'), tray)
  const shelf = new ShelfPanel(document.querySelector('#shelf'), rack, volumes, onError)
  new Atlas(document.querySelector('#atlas'), volumes)
  const open = bindViews()
  const measure = document.querySelector('#measure')
  const print = document.querySelector('#print')
  const status = document.querySelector('#status')
  const caption = document.querySelector('#caption')
  const tabs = [...document.querySelectorAll('[data-open]')]
  let busy = false

  function verdict() {
    return judgeEdition(desk.current, experiment.last)
  }

  function refresh() {
    const result = verdict()
    reading.render(experiment.last, result)
    print.disabled = busy || !result.allowed
    caption.textContent = desk.current.name + ' / ' + desk.current.language.toUpperCase() + ' / ' + desk.current.screen
  }

  function lock(value) {
    busy = value
    editor.lock(value)
    measure.disabled = value
    print.disabled = value || !verdict().allowed
    for (const tab of tabs) tab.disabled = value
  }

  async function takeReading() {
    if (busy) throw new Error('A reading is already in progress')
    open('compose')
    errorBox.hidden = true
    status.textContent = 'Measuring type…'
    lock(true)
    try {
      const proof = await experiment.measure(desk.current)
      tray.keep(proof)
      status.textContent = verdict().allowed ? 'Ready to print' : 'Impression held'
      return proof
    } finally {
      lock(false)
      refresh()
    }
  }

  async function publish() {
    if (busy) throw new Error('Wait for the measurement')
    const record = await rack.publish(desk.current, experiment.last, volumes)
    shelf.render()
    status.textContent = 'Printed to rack'
    return record
  }

  desk.subscribe(draft => {
    experiment.reset()
    surface.compose(draft)
    editor.render()
    status.textContent = 'Unmeasured'
    refresh()
  })
  measure.addEventListener('click', () => takeReading().catch(onError))
  print.addEventListener('click', () => publish().catch(onError))
  window.addEventListener('storage', () => shelf.render())
  surface.compose(desk.current)
  refresh()
  return { desk, experiment, tray, rack, shelf, volumes, takeReading, publish, verdict }
}

export const workbench = openWorkbench()
workbench.catch(error => reportError(document.querySelector('#error'), error))
