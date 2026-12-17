// La versión que dicen los README tiene que ser la de package.json (§14.4): si se sube una, hay que subir todas.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const read = (f: string) => readFileSync(join(import.meta.dirname, '..', f), 'utf8')
const { version } = JSON.parse(read('package.json')) as { version: string }

it.each([
  ['README.md', /^> Version (\S+) \(/m],
  ['README.es.md', /^> Versión (\S+) \(/m],
])('%s dice la versión de package.json', (file, line) => {
  expect(line.exec(read(file))?.[1], `cambia la versión en ${file}`).toBe(version)
})
