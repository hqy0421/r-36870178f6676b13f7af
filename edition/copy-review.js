import { codeLabel } from '../catalog/charmap.js'
import { inkCharacters } from './demand.js'

export function checkCopy(text, volumes) {
  const characters = inkCharacters(text)
  const known = new Map()
  for (const volume of volumes) {
    for (const point of volume.points) {
      if (!known.has(point)) known.set(point, volume.id)
    }
  }
  const byVolume = new Map()
  const absent = []
  const frequencies = new Map()
  for (const character of text) {
    frequencies.set(character, (frequencies.get(character) ?? 0) + 1)
  }
  for (const character of characters) {
    const point = character.codePointAt(0)
    const id = known.get(point)
    const item = {
      character,
      label: codeLabel(point),
      count: frequencies.get(character),
    }
    if (!id) {
      absent.push(item)
      continue
    }
    if (!byVolume.has(id)) byVolume.set(id, [])
    byVolume.get(id).push(item)
  }
  return { absent, byVolume, lines: text.split(/\r\n?|\n/u).length }
}
