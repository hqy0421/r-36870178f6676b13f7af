import { cp, mkdir, readdir } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { openLibrary } from '../catalog/library.js'

const source = fileURLToPath(new URL('../', import.meta.url))
const output = join(source, 'dist')
const groups = ['catalog', 'desk', 'delivery', 'edition', 'evidence', 'release']
await openLibrary(source)
await mkdir(output, { recursive: true })
await cp(join(source, 'index.html'), join(output, 'index.html'))
await cp(join(source, 'assets'), join(output, 'assets'), { recursive: true })
let modules = 0
for (const group of groups) {
  await mkdir(join(output, group), { recursive: true })
  for (const filename of await readdir(join(source, group))) {
    if (!filename.endsWith('.js') && !filename.endsWith('.css')) continue
    const file = join(source, group, filename)
    if (filename.endsWith('.js')) {
      const check = spawnSync(process.execPath, ['--check', file], { stdio: 'inherit' })
      if (check.status !== 0) process.exit(check.status ?? 1)
      modules++
    }
    await cp(file, join(output, group, filename))
  }
}
console.log('Built ' + modules + ' modules and the local specimens into dist/')
