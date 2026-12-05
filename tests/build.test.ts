import { existsSync, readFileSync, statSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Ajv } from 'ajv'
import addFormatsModule from 'ajv-formats'
import { beforeAll, describe, expect, it } from 'vitest'
import { BUILD_MARKER, build, type BuildResult } from '../src/cli/build.js'

const FIXTURE = join(import.meta.dirname, 'fixtures', 'demo')
let r: BuildResult
const read = (f: string) => readFileSync(join(r.outDir, f), 'utf8')

beforeAll(async () => {
  const out = join(await mkdtemp(join(tmpdir(), 'ax-build-')), 'ax-dist')
  r = await build({ cwd: FIXTURE, outDir: out })
}, 60_000)

describe('build', () => {
  it('genera todos los archivos del paquete', () => {
    expect(r.files).toEqual([
      'README.md',
      'THIRD_PARTY_NOTICES.txt',
      'llms.txt',
      'package.json',
      'server.js',
      'server.json',
      'skills/ax-demo-server/SKILL.md',
    ])
    expect(existsSync(join(r.outDir, BUILD_MARKER))).toBe(true)
    expect(statSync(join(r.outDir, 'server.js')).mode & 0o111).not.toBe(0)
    expect(read('server.js').startsWith('#!/usr/bin/env node\n')).toBe(true)
  })

  it('describe las herramientas con ejemplo deducido del esquema', () => {
    expect(r.tools.map((t) => [t.name, t.tier, t.example])).toEqual([
      ['quick_scan', 'free', { url: 'https://www.example.eu' }],
      ['full_report', 'paid', { url: 'https://example.com' }],
      ['always_fails', 'free', {}],
    ])
  })

  it('server.json cumple el esquema oficial 2025-12-11 y casa con package.json', () => {
    const schema = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', 'server.schema.2025-12-11.json'), 'utf8'))
    const ajv = new Ajv({ strict: false, allErrors: true })
    const addFormats = addFormatsModule as unknown as (a: Ajv) => Ajv
    addFormats(ajv)
    const sj = JSON.parse(read('server.json'))
    const ok = ajv.validate(schema, sj)
    expect(ajv.errors ?? []).toEqual([])
    expect(ok).toBe(true)

    const pkg = JSON.parse(read('package.json'))
    expect(pkg.mcpName).toBe(sj.name)
    expect(pkg.name).toBe(sj.packages[0].identifier)
    expect(pkg.version).toBe(sj.packages[0].version)
    expect(pkg.bin).toEqual({ 'ax-demo-server': 'server.js' })
    expect(pkg.dependencies).toBeUndefined()
    expect(sj.packages[0].environmentVariables).toEqual([
      expect.objectContaining({ name: 'AX_LICENSE_KEY', isSecret: true, isRequired: false }),
    ])
  })

  it('THIRD_PARTY_NOTICES incluye cada librería empaquetada con su licencia', () => {
    const notices = read('THIRD_PARTY_NOTICES.txt')
    const names = r.bundled.map((b) => b.slice(0, b.lastIndexOf('@')))
    expect(names).toEqual(expect.arrayContaining(['@modelcontextprotocol/server', 'zod', 'ax-deploy']))
    for (const b of r.bundled) expect(notices).toContain(b.replace(/@([^@]+)$/, ' $1'))
    expect(notices).toContain('MIT License') // zod
    expect(notices).toContain('Apache License') // SDK MCP y ax-deploy
  })

  it('llms.txt sigue el formato: H1, resumen en cita y sin H2 de contenido', () => {
    const t = read('llms.txt')
    expect(t.startsWith('# AX Demo\n\n> Servidor de prueba de ax-deploy.\n')).toBe(true)
    expect(t).toContain('### quick_scan (free)')
    expect(t).toContain('- `url` (string, uri, required): Página a revisar.')
    expect(t).toContain('Example input: `{"url":"https://www.example.eu"}`')
    expect(t).not.toMatch(/^## /m)
  })

  it('SKILL.md tiene frontmatter válido y su carpeta se llama como la skill', () => {
    const s = read('skills/ax-demo-server/SKILL.md')
    const front = s.split('---')[1] ?? ''
    expect(front).toMatch(/^name: ax-demo-server$/m)
    expect(front).toMatch(/^description: ".+"$/m)
    expect(s).toContain('claude mcp add --transport stdio ax-demo-server -- npx -y ax-demo-server')
  })

  it('no vacía una carpeta de salida con archivos ajenos', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ax-foreign-'))
    await writeFile(join(dir, 'importante.txt'), 'no me borres')
    await expect(build({ cwd: FIXTURE, outDir: dir })).rejects.toThrow(/no generó ax-deploy/)
    expect(existsSync(join(dir, 'importante.txt'))).toBe(true)
  })

  it('rechaza como salida la propia carpeta del proyecto', async () => {
    await expect(build({ cwd: FIXTURE, outDir: '.' })).rejects.toThrow(/no puede ser el proyecto/)
  })

  it('explica el error si ax.tools.ts no exporta una lista', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ax-bad-'))
    await writeFile(join(dir, 'ax.config.json'), readFileSync(join(FIXTURE, 'ax.config.json')))
    await writeFile(join(dir, 'ax.tools.ts'), 'export default 42\n')
    await expect(build({ cwd: dir })).rejects.toThrow(/export default \[defineTool/)
  })
})
