import { existsSync, readFileSync, statSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Ajv } from 'ajv'
import addFormatsModule from 'ajv-formats'
import { beforeAll, describe, expect, it } from 'vitest'
import { BUILD_MARKER, build, type BuildResult } from '../src/cli/build.js'
import { testPaymentsNotice } from '../src/generate/describe.js'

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
      'altas/github-mcp-registry.md',
      'altas/glama.md',
      'altas/hol-plugins.md',
      'altas/mcp-so.md',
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

  it('kit de Glama: sin "maintainers" no hay glama.json y la guía dice cómo conseguirlo', () => {
    expect(r.glama.json).toBe(false)
    expect(existsSync(join(r.outDir, 'altas', 'glama.json'))).toBe(false)
    const g = read('altas/glama.md')
    expect(g).toContain('| GitHub repository URL | https://github.com/cognesian/ax-deploy |')
    expect(g).toContain('| Name | AX Demo |')
    expect(g).toContain('| Description | Servidor de prueba de ax-deploy. |')
    expect(g).toContain('https://glama.ai/mcp/servers')
    expect(g).toMatch(/añade `"maintainers"/)
    // El proyecto está en una subcarpeta del repositorio de ax-deploy: Glama mira la raíz.
    expect(g).toContain('`tests/fixtures/demo`')
    expect(r.glama.checks.map((c) => [c.name, c.ok])).toEqual([
      ['repositorio', true], ['repositorio solo de la herramienta', false], ['licencia', true], ['archivo LICENSE', true], ['README', true], ['maintainers', false],
    ])
    // El kit no entra en el paquete npm.
    expect(JSON.parse(read('package.json')).files).not.toContain('altas')
  })

  it('kit de altas asistidas: HOL, GitHub MCP Registry y mcp.so, fuera del paquete npm', () => {
    expect(r.kits.map((k) => [k.name, k.file])).toEqual([
      ['HOL Plugins', 'altas/hol-plugins.md'],
      ['GitHub MCP Registry', 'altas/github-mcp-registry.md'],
      ['mcp.so', 'altas/mcp-so.md'],
    ])
    expect(read('altas/hol-plugins.md')).toContain('- [AX Demo](https://github.com/cognesian/ax-deploy) - MCP server: Servidor de prueba de ax-deploy.')
    expect(read('altas/github-mcp-registry.md')).toContain('Registry name: `io.github.cognesian/ax-demo-server`')
    expect(read('altas/mcp-so.md')).toContain('| Repository URL (obligatorio) | https://github.com/cognesian/ax-deploy |')
    // El proyecto está en una subcarpeta del repositorio de ax-deploy: los tres kits lo avisan.
    for (const k of r.kits) {
      expect(k.checks.find((c) => c.name === 'repositorio solo de la herramienta')?.ok, k.name).toBe(false)
    }
    expect(JSON.parse(read('package.json')).files.some((f: string) => f.startsWith('altas'))).toBe(false)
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

  it('server.js lleva solo los datos públicos de Polar y ningún token', () => {
    const js = read('server.js')
    expect(js).toContain('3f2b8c1e-7a4d-4e9b-9c2a-1d5e6f7a8b9c')
    expect(js).toContain('https://example.com/checkout/ax-demo')
    expect(js).toContain('/v1/customer-portal/license-keys/validate')
    expect(js).not.toMatch(/polar_(oat|pat|at)_/i)
    expect(js).not.toMatch(/POLAR_[A-Z_]*(TOKEN|SECRET)/)
  })

  it('la documentación explica PAYMENT_REQUIRED y enlaza la compra', () => {
    expect(read('README.md')).toContain('Buy a license: https://example.com/checkout/ax-demo')
    expect(read('llms.txt')).toContain('PAYMENT_REQUIRED')
    expect(read('skills/ax-demo-server/SKILL.md')).toContain('unlock.checkout_url')
  })

  it('exige billing si hay herramientas de pago', async () => {
    // Dentro del repo, para que ax.tools.ts encuentre zod en node_modules. Se borra al terminar.
    const dir = await mkdtemp(join(import.meta.dirname, 'fixtures', '.tmp-nobilling-'))
    try {
      const { billing: _b, ...config } = JSON.parse(readFileSync(join(FIXTURE, 'ax.config.json'), 'utf8'))
      await writeFile(join(dir, 'ax.config.json'), JSON.stringify(config))
      await writeFile(join(dir, 'ax.tools.ts'), readFileSync(join(FIXTURE, 'ax.tools.ts')))
      await expect(build({ cwd: dir })).rejects.toThrow(/full_report.*billing/)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('explica el error si ax.tools.ts no exporta una lista', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ax-bad-'))
    await writeFile(join(dir, 'ax.config.json'), readFileSync(join(FIXTURE, 'ax.config.json')))
    await writeFile(join(dir, 'ax.tools.ts'), 'export default 42\n')
    await expect(build({ cwd: dir })).rejects.toThrow(/export default \[defineTool/)
  })
})

describe('aviso de pagos de prueba', () => {
  const paid = [{ tier: 'free' as const }, { tier: 'paid' as const }]
  it('solo aparece con herramientas de pago y Polar sandbox', () => {
    expect(testPaymentsNotice({ sandbox: true }, paid)).toMatch(/^DEMO WITH TEST PAYMENTS/)
    expect(testPaymentsNotice({ sandbox: false }, paid)).toBeUndefined()
    expect(testPaymentsNotice(undefined, paid)).toBeUndefined()
    expect(testPaymentsNotice({ sandbox: true }, [{ tier: 'free' }])).toBeUndefined()
  })
})
