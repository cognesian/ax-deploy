// Tests del kit de Glama (§12.2): glama.json según el esquema publicado por Glama y requisitos sin red.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Ajv } from 'ajv'
import { describe, expect, it } from 'vitest'
import { parseConfig } from '../src/core/config.js'
import { GLAMA_SCHEMA, glamaChecks, glamaJson, glamaJsonProblem, glamaKit } from '../src/generate/glama.js'

const config = parseConfig({
  name: 'mi-servidor',
  version: '1.0.0',
  description: 'Comprueba qué dominios externos reciben la IP de los visitantes.',
  mcpName: 'io.github.acme/mi-servidor',
  title: 'Mi Servidor',
  license: 'MIT',
  repository: 'https://github.com/acme/mi-servidor',
  maintainers: ['ana', 'pepe'],
})

/** Repositorio temporal con `.git`; el proyecto, en la raíz o en una subcarpeta. */
async function repo(o: { license?: boolean; readme?: boolean; sub?: string } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'ax-glama-'))
  mkdirSync(join(root, '.git'))
  if (o.license ?? true) writeFileSync(join(root, 'LICENSE'), 'MIT License\n')
  if (o.readme ?? true) writeFileSync(join(root, 'README.md'), '# mi-servidor\n')
  const cwd = o.sub ? join(root, o.sub) : root
  mkdirSync(cwd, { recursive: true })
  return cwd
}

describe('glama.json', () => {
  it('cumple el esquema oficial de Glama (copia del 2026-12-11)', () => {
    const schema = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', 'glama.schema.2026-12-11.json'), 'utf8'))
    const ajv = new Ajv({ strict: false, allErrors: true })
    const json = glamaJson(config)
    expect(json).toEqual({ $schema: GLAMA_SCHEMA, maintainers: ['ana', 'pepe'] })
    expect(ajv.validate(schema, json)).toBe(true)
    expect(GLAMA_SCHEMA).toBe(schema.$id)
  })

  it('sin maintainers no se genera', () => {
    const { maintainers: _m, ...rest } = config
    expect(glamaJson(rest)).toBeUndefined()
  })

  it('detecta un glama.json que no sirve', () => {
    expect(glamaJsonProblem({ $schema: GLAMA_SCHEMA, maintainers: ['ana'] })).toBeUndefined()
    expect(glamaJsonProblem({})).toMatch(/falta "maintainers"/)
    expect(glamaJsonProblem({ maintainers: [] })).toMatch(/vacío/)
    expect(glamaJsonProblem({ maintainers: ['ana', 'ana'] })).toMatch(/repetidos/)
    expect(glamaJsonProblem({ maintainers: [1] })).toMatch(/texto/)
    expect(glamaJsonProblem([])).toMatch(/objeto/)
  })
})

describe('requisitos y guía de Glama', () => {
  it('todo en orden en la raíz del repositorio', async () => {
    const cwd = await repo()
    expect(glamaChecks(cwd, config).every((c) => c.ok)).toBe(true)
    const kit = glamaKit(cwd, config)
    expect(kit.guide).toContain('| GitHub repository URL | https://github.com/acme/mi-servidor |')
    expect(kit.guide).toContain('| Name | Mi Servidor |')
    expect(kit.guide).toContain(`| Description | ${config.description} |`)
    expect(kit.guide).toContain('"maintainers": [')
    expect(kit.guide).not.toMatch(/subcarpeta/)
    // Valores del Dockerfile de Glama y aviso de que la versión va fijada (§14.4).
    expect(kit.guide).toContain('| Build steps | `["npm install -g mi-servidor@1.0.0"]` |')
    expect(kit.guide).toContain('| CMD arguments | `["mi-servidor"]` |')
    expect(kit.guide).toMatch(/En cada publicación:.*cambia en Glama la versión/)
    // Sin rutas absolutas del ordenador del constructor.
    expect(kit.guide).not.toContain(cwd)
  })

  it('paquete con ámbito: se instala con su nombre entero y se arranca con el comando que crea', async () => {
    const { guide } = glamaKit(await repo(), { ...config, name: '@acme/mi-servidor' })
    expect(guide).toContain('`["npm install -g @acme/mi-servidor@1.0.0"]`')
    expect(guide).toContain('| CMD arguments | `["mi-servidor"]` |')
  })

  it('sin LICENSE ni README en la raíz: dice qué falta; el README de una subcarpeta no cuenta', async () => {
    const cwd = await repo({ license: false, readme: false, sub: 'paquetes/servidor' })
    writeFileSync(join(cwd, 'README.md'), '# solo en la subcarpeta\n')
    const checks = glamaChecks(cwd, config)
    expect(checks.find((c) => c.name === 'archivo LICENSE')).toMatchObject({ ok: false, detail: expect.stringMatching(/LICENSE/) })
    expect(checks.find((c) => c.name === 'README')).toMatchObject({ ok: false, detail: expect.stringMatching(/raíz del repositorio/) })
    expect(glamaKit(cwd, config).guide).toContain('`paquetes/servidor`')
  })

  it('sin licencia ni repositorio en ax.config.json', async () => {
    const cwd = await repo()
    const { license: _l, repository: _r, ...rest } = config
    const checks = glamaChecks(cwd, rest)
    expect(checks.find((c) => c.name === 'licencia')?.ok).toBe(false)
    expect(checks.find((c) => c.name === 'repositorio')).toMatchObject({ ok: false, detail: expect.stringMatching(/GitHub/) })
  })
})
