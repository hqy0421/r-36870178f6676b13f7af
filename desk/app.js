import { ComposingDesk, draftKey } from '../edition/document.js'
import { printSetScreens } from '../edition/formats.js'
import { PaperSurface } from '../evidence/geometry.js'
import { Experiment } from '../evidence/experiment.js'
import { judgeEdition, judgePrintSet } from '../release/admission.js'
import { PrintRack } from '../release/rack.js'
import { ReadingTray } from '../release/comparison.js'
import { EditionEditor } from './editor.js'
import { Atlas } from './atlas.js'
import { ReadingPanel } from './reading.js'
import { ShelfPanel } from './shelf.js'
import { renderSetPanel } from './set-panel.js'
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
  const setBox = document.querySelector('#print-set')
  const tabs = [...document.querySelectorAll('[data-open]')]
  let busy = false
  // Result of the latest dual-column submission check shown in the controls.
  let lastSet = null
  // Latest standalone Measure reading per paper screen (used by the single
  // publish contract and by callers that measure the columns one by one).
  const columnProofs = new Map()
  let baseSignature = draftKey({ ...desk.current, screen: printSetScreens[0] })

  function renderSet() {
    renderSetPanel(setBox, lastSet)
  }
  renderSet()

  function verdict() {
    return judgeEdition(desk.current, experiment.last)
  }

  function refresh(proof = experiment.last, result = verdict()) {
    reading.render(proof, result)
    print.disabled = busy
    if (proof) {
      caption.textContent = proof.draft.name + ' / ' + proof.draft.language.toUpperCase()
        + ' / ' + proof.draft.screen
    } else {
      caption.textContent = desk.current.name + ' / ' + desk.current.language.toUpperCase()
        + ' / ' + desk.current.screen
    }
  }

  function lock(value) {
    busy = value
    editor.lock(value)
    measure.disabled = value
    // The Print action runs its own dual-column admission, so it stays
    // available while the current reading is held; the hold is reported by
    // the set gate instead of silently disabling the submission.
    print.disabled = value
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
      columnProofs.set(proof.draft.screen, proof)
      status.textContent = verdict().allowed ? 'Ready to print' : 'Impression held'
      return proof
    } finally {
      lock(false)
      refresh()
    }
  }

  // Measure the SAME draft on both paired papers in order: Cabinet label
  // (柜签, narrow 'label') first, Ticket column (票签, wide 'ticket') second.
  // Every layout is a real browser reading with its own font delivery,
  // geometry, motion window and ink witness.
  async function measurePrintSet() {
    if (busy) throw new Error('A reading is already in progress')
    open('compose')
    errorBox.hidden = true
    const base = desk.current
    lock(true)
    try {
      const inputs = []
      for (const screen of printSetScreens) {
        status.textContent = 'Measuring ' + screen + ' column…'
        const proof = await experiment.measure({ ...base, screen })
        tray.keep(proof)
        columnProofs.set(screen, proof)
        inputs.push({ screen, draft: proof.draft, proof })
      }
      const verdictSet = judgePrintSet(base, inputs)
      // The verdict columns carry draft, proof, allowed and tagged reasons,
      // and are also accepted directly by rack.publishSet.
      lastSet = { baseDraft: structuredClone(base), columns: verdictSet.columns, verdict: verdictSet }
      renderSet()
      status.textContent = verdictSet.allowed
        ? 'Both columns measured — ready to print the set'
        : 'Print set held — see the two column checks'
      // The stage and reading panel end on the second (wide ticket) column.
      const lastColumn = verdictSet.columns.at(-1)
      refresh(lastColumn.proof, lastColumn.verdict)
      caption.textContent = base.name + ' / ' + base.language.toUpperCase()
        + ' / label + ticket (print set)'
      return lastSet
    } finally {
      lock(false)
      refresh(experiment.last, experiment.last ? judgeEdition(experiment.last.draft, experiment.last) : verdict())
    }
  }

  // Legacy single-impression publish (the last measured paper only).
  async function publish() {
    if (busy) throw new Error('Wait for the measurement')
    const record = await rack.publish(desk.current, experiment.last, volumes)
    shelf.render()
    status.textContent = 'Printed to rack'
    return record
  }

  // One submission that admits both actual layouts together. A held column
  // rejects the whole set before the rack is mutated, so the hung original
  // impression stays in place.
  async function publishSet() {
    if (busy) throw new Error('Wait for the measurement')
    const reading = await measurePrintSet()
    const record = await rack.publishSet(reading.baseDraft, reading.columns, volumes)
    shelf.render()
    status.textContent = 'Printed the Cabinet label and Ticket column set to rack'
    return record
  }

  desk.subscribe(current => {
    const signature = draftKey({ ...current, screen: printSetScreens[0] })
    if (signature !== baseSignature) {
      baseSignature = signature
      columnProofs.clear()
      lastSet = null
      renderSet()
    }
    experiment.reset()
    surface.compose(current)
    editor.render()
    status.textContent = 'Unmeasured'
    refresh()
  })
  measure.addEventListener('click', () => takeReading().catch(onError))
  print.addEventListener('click', () => publishSet().catch(onError))
  window.addEventListener('storage', () => shelf.render())
  surface.compose(desk.current)
  refresh()
  return {
    desk, experiment, tray, rack, shelf, volumes,
    takeReading, publish, publishSet, measurePrintSet,
    takeSetReading: measurePrintSet,
    printSet: publishSet,
    verdict,
    getSetReading: () => lastSet,
    columnProofs,
  }
}

export const workbench = openWorkbench()
workbench.catch(error => reportError(document.querySelector('#error'), error))
