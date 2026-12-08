export function element(tag, text = '', className = '') {
  const node = document.createElement(tag)
  if (text !== '') node.textContent = text
  if (className) node.className = className
  return node
}

export function command(label, handler, className = '') {
  const node = element('button', label, className)
  node.type = 'button'
  node.addEventListener('click', handler)
  return node
}

export function selectField(label, choices, value, handler) {
  const control = element('select')
  for (const choice of choices) {
    const option = element('option', choice.label)
    option.value = choice.value
    control.append(option)
  }
  control.value = value
  control.addEventListener('change', () => handler(control.value))
  return field(label, control)
}

export function field(label, control) {
  const wrapper = element('label', '', 'field')
  wrapper.append(element('span', label), control)
  return wrapper
}

export function decimalField(label, value, min, max, step, handler) {
  const control = element('input')
  control.type = 'number'
  control.min = String(min)
  control.max = String(max)
  control.step = String(step)
  control.value = String(value)
  control.addEventListener('change', () => {
    if (control.reportValidity() && Number.isFinite(control.valueAsNumber)) {
      handler(control.valueAsNumber)
    } else {
      control.value = String(value)
    }
  })
  return field(label, control)
}

export function table(headers, rows, caption = '') {
  const node = element('table')
  if (caption) node.append(element('caption', caption))
  const head = element('thead')
  const titles = element('tr')
  for (const title of headers) {
    const th = element('th', title)
    th.scope = 'col'
    titles.append(th)
  }
  head.append(titles)
  const body = element('tbody')
  for (const row of rows) {
    const tr = element('tr')
    for (const item of row) {
      const cell = element('td')
      if (item instanceof Node) cell.append(item)
      else cell.textContent = item === null || item === undefined ? '—' : String(item)
      tr.append(cell)
    }
    body.append(tr)
  }
  node.append(head, body)
  const scroll = element('div', '', 'table-scroll')
  scroll.append(node)
  return scroll
}

export function facts(items) {
  const node = element('dl', '', 'facts')
  for (const [name, value] of items) {
    const pair = element('div')
    pair.append(element('dt', name), element('dd', String(value)))
    node.append(pair)
  }
  return node
}

export function details(label, ...children) {
  const node = element('details')
  node.append(element('summary', label), ...children)
  return node
}

export function bytes(value) {
  if (!Number.isFinite(value)) return 'unobserved'
  if (value < 1024) return value + ' B'
  return (value / 1024).toFixed(1) + ' KiB'
}

export function ms(value) {
  return Number.isFinite(value) ? value.toFixed(1) + ' ms' : '—'
}

export function signed(value, digits = 0) {
  if (!Number.isFinite(value)) return '—'
  return (value > 0 ? '+' : '') + value.toFixed(digits)
}

export function readingTime(iso) {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(iso))
}

export function reportError(node, error) {
  node.hidden = false
  node.setAttribute('role', 'alert')
  node.textContent = error?.message || String(error)
}

export async function getJSON(path) {
  const response = await fetch(path)
  if (!response.ok) throw new Error('Reading ' + path + ' returned ' + response.status)
  return response.json()
}
