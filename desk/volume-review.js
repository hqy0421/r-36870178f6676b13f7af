import { codeLabel } from '../catalog/charmap.js'
import { advanceProfile, overlapRows } from '../catalog/metrics.js'
import { details, element, facts, selectField, table } from './elements.js'

function normalized(value, units) {
  return (value / units).toFixed(3) + ' em'
}

function distribution(volume) {
  const profile = advanceProfile(volume.advances)
  const rows = profile.groups.map(item => [
    item.advance, normalized(item.advance, volume.units), item.count,
    (item.count / volume.points.length * 100).toFixed(1) + '%',
  ])
  return [
    facts([
      ['Minimum', normalized(profile.min, volume.units)],
      ['Maximum', normalized(profile.max, volume.units)],
      ['Mean', normalized(profile.mean, volume.units)],
      ['Median', normalized(profile.median, volume.units)],
    ]),
    table(['Advance units', 'Normalized advance', 'Glyphs', 'Share'], rows),
  ]
}

function compareWith(primary, secondary) {
  const rows = overlapRows([primary, secondary])
  if (!rows.length) {
    return element('p', 'These volumes cover disjoint characters.', 'note')
  }
  return table(['Character', 'Code', primary.label, secondary.label, 'Width gap'], rows.map(item => [
    String.fromCodePoint(item.cp),
    codeLabel(item.cp),
    item.memberships[0].em.toFixed(3) + ' em',
    item.memberships[1].em.toFixed(3) + ' em',
    item.gap.toFixed(3) + ' em',
  ]))
}

export function volumeReview(primary, others) {
  const panel = element('div')
  const rivals = others.filter(volume => volume.id !== primary.id)
  const result = element('div')
  const mount = id => {
    const other = rivals.find(item => item.id === id)
    if (other) result.replaceChildren(compareWith(primary, other))
  }
  if (rivals.length) {
    panel.append(selectField('Compare character coverage with', rivals.map(volume => ({
      value: volume.id,
      label: volume.label,
    })), rivals[0].id, mount), result)
    mount(rivals[0].id)
  }
  return details('Advance widths and coverage', ...distribution(primary), panel)
}
