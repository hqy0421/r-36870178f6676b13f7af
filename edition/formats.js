const screens = {
  // 票签 · wide column of the gallery print set
  ticket: { label: 'Ticket column', zh: '票签', width: 350, height: 360, padding: 18 },
  poster: { label: 'Lobby poster', width: 560, height: 490, padding: 28 },
  // 柜签 · narrow column of the gallery print set
  label: { label: 'Cabinet label', zh: '柜签', width: 290, height: 250, padding: 16 },
}

// One gallery submission prints the same draft on both label papers.
// The narrow Cabinet label (柜签) is measured first, the wide Ticket
// column (票签) second; a print set is admitted only when BOTH pass.
export const printSetScreens = Object.freeze(['label', 'ticket'])

const roles = {
  mast: { label: 'Masthead', size: 34, leading: 1.12, after: 16, ink: 'display' },
  title: { label: 'Work title', size: 28, leading: 1.18, after: 12, ink: 'display' },
  index: { label: 'Accession number', size: 20, leading: 1.25, after: 16, ink: 'display' },
  body: { label: 'Curatorial note', size: 16, leading: 1.48, after: 14, ink: 'system' },
  footer: { label: 'Imprint', size: 14, leading: 1.25, after: 4, ink: 'system' },
}

const substitutes = {
  book: { label: 'Book serif', stack: 'Georgia, "Times New Roman", serif' },
  desk: { label: 'Desk sans', stack: 'Arial, sans-serif' },
  mono: { label: 'Inventory mono', stack: '"Courier New", monospace' },
}

export const languages = Object.freeze({ en: 'English', el: 'Ελληνικά' })

function choice(table, key, kind) {
  if (!Object.hasOwn(table, key)) throw new Error('Unknown ' + kind + ' ' + key)
  return { ...table[key] }
}

export function screenSpec(key) {
  return choice(screens, key, 'screen')
}

// The two paper types that share one print submission, in measurement order.
export function printColumns() {
  return printSetScreens.map(screen => ({ screen, ...screenSpec(screen) }))
}

export function columnLabel(screen) {
  return screenSpec(screen).label
}

export function roleSpec(key) {
  return choice(roles, key, 'type role')
}

export function substituteSpec(key) {
  return choice(substitutes, key, 'substitute')
}

export function formatOptions() {
  const options = table => Object.entries(table).map(([value, spec]) => ({
    value,
    label: spec.label,
  }))
  return {
    screen: options(screens),
    role: options(roles),
    substitute: options(substitutes),
    language: Object.entries(languages).map(([value, label]) => ({ value, label })),
  }
}

export function blockStyle(role, scale) {
  const spec = roleSpec(role)
  return {
    fontSize: Math.round(spec.size * scale * 10) / 10 + 'px',
    lineHeight: String(spec.leading),
    margin: '0',
    marginBottom: spec.after + 'px',
    fontWeight: '400',
    letterSpacing: 'normal',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    fontSynthesis: 'none',
  }
}
