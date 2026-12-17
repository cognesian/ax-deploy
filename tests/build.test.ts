import { existsSync, readFileSync, statSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Ajv } from 'ajv'
import addFormatsModule from 'ajv-formats'
import { beforeAll, describe, expect, it } from 'vitest'
import { BUILD_MARKER, build, type BuildResult } from '../src/cli/build.js'
import { parseConfig } from '../src/core/config.js'
import { testPaymentsNotice, type ToolInfo } from '../src/generate/describe.js'
import { skillDescription } from '../src/generate/skill-md.js'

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
      'altas/repositorio.md',
      'altas/repositorio/.github/dependabot.yml',
      'altas/repositorio/SECURITY.md',
      'llms-full.txt',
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
    expect(pkg.files).toContain('llms-full.txt')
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

  it('llms.txt sigue la propuesta v2.1: H1, cita, detalle con H3 y una sola H2 final con la lista de archivos', () => {
    const t = read('llms.txt')
    expect(t.startsWith('# AX Demo\n\n> Servidor de prueba de ax-deploy.\n')).toBe(true)
    expect(t).toContain('### quick_scan (free)')
    expect(t).toContain('- `url` (string, uri, required): Página a revisar.')
    expect(t).toContain('Example input: `{"url":"https://www.example.eu"}`')
    // Solo una H2 (la lista de archivos) y todo lo que va debajo son enlaces `- [nombre](url): notas`.
    expect(t.match(/^## .*/gm)).toEqual(['## Docs'])
    const files = t.slice(t.indexOf('## Docs\n')).split('\n').slice(1).filter(Boolean)
    expect(files.length).toBe(3)
    for (const l of files) expect(l).toMatch(/^- \[[^\]]+\]\([^)\s]+\)(: .+)?$/)
    expect(t).toContain('- [Full documentation](llms-full.txt): ')
    expect(t).toContain('- [Agent skill](skills/ax-demo-server/SKILL.md): ')
    expect(t.match(/^# /gm)).toHaveLength(1)
  })

  it('documentación por intención: problemas → herramienta antes que las herramientas', () => {
    const lines = [
      '- "¿De qué dominio es esta URL?" → `quick_scan` (free)',
      '- "Which domain does this link point to?" → `quick_scan` (free)',
      // Sin "problems": la primera frase de su descripción, sin comillas.
      '- Informe completo. → `full_report` (paid, 4.50 EUR, one-time, via Polar, test mode)',
      '- Falla siempre, para probar errores. → `always_fails` (free)',
    ].join('\n')
    for (const f of ['README.md', 'llms.txt', 'llms-full.txt', 'skills/ax-demo-server/SKILL.md']) {
      const t = read(f)
      expect(t, f).toContain(lines)
      const tools = t.indexOf('### quick_scan')
      expect(t.indexOf(lines), f).toBeLessThan(tools)
    }
    const readme = read('README.md')
    const order = ['## What it solves', '## Install', '### Claude Code', '### Claude Desktop', '### Prompt for your agent', '### Run it with npx', '## Tools']
    const pos = order.map((h) => readme.indexOf(`\n${h}\n`))
    expect(pos.every((p) => p > 0)).toBe(true)
    expect([...pos].sort((a, b) => a - b)).toEqual(pos)
  })

  it('ejemplos reales de instalación con npx (los demás clientes, en install.test.ts)', () => {
    const readme = read('README.md')
    for (const cmd of [
      'claude mcp add --transport stdio ax-demo-server -- npx -y ax-demo-server',
      'claude mcp add --scope user --transport stdio ax-demo-server -- npx -y ax-demo-server',
      // --env antes de --transport: si va justo antes del nombre, Claude Code lo lee como otra pareja KEY=value.
      'claude mcp add --env AX_LICENSE_KEY=<your-license-key> --transport stdio ax-demo-server -- npx -y ax-demo-server',
      '```bash\nnpx -y ax-demo-server\n```',
    ]) {
      expect(readme).toContain(cmd)
      expect(read('llms-full.txt')).toContain(cmd)
    }
    expect(readme).toContain('`claude mcp list`')
    expect(readme).toContain('start a new Claude Code session')
    expect(readme).toContain('- "¿De qué dominio es esta URL?"\n- "Which domain does this link point to?"')
    const blocks = [...readme.matchAll(/```json\n([\s\S]*?)\n```/g)].map((m) => JSON.parse(m[1]!))
    expect(blocks).toContainEqual({ mcpServers: { 'ax-demo-server': { command: 'npx', args: ['-y', 'ax-demo-server'] } } })
    expect(blocks).toContainEqual({
      mcpServers: { 'ax-demo-server': { command: 'npx', args: ['-y', 'ax-demo-server'], env: { AX_LICENSE_KEY: '<your-license-key>' } } },
    })
  })

  it('llms-full.txt: todo en un archivo, con esquema JSON, anotaciones y respuestas exactas', () => {
    const t = read('llms-full.txt')
    expect(t.startsWith('# AX Demo\n\n> Servidor de prueba de ax-deploy.\n')).toBe(true)
    expect(t).toMatch(/DEMO WITH TEST PAYMENTS/)
    expect(t).toContain('- Official MCP Registry: `io.github.cognesian/ax-demo-server`')
    expect(t).toContain('### quick_scan (free)')
    expect(t).toContain('Behavior (hints declared by the author): Read-only: it does not modify anything. It does not contact external systems.')
    const blocks = [...t.matchAll(/```json\n([\s\S]*?)\n```/g)].map((m) => JSON.parse(m[1]!))
    // El esquema JSON de entrada de cada herramienta, tal como lo recibe el agente.
    expect(blocks).toContainEqual(r.tools[0]!.inputSchema)
    const pr = blocks.find((b) => b.status === 'PAYMENT_REQUIRED')
    expect(pr.unlock).toMatchObject({
      provider: 'polar',
      checkout_url: 'https://example.com/checkout/ax-demo',
      price: { amount: 4.5, currency: 'EUR', type: 'one_time' },
    })
    expect(pr.unlock.instructions_for_agent).toMatch(/^Nothing was charged/)
    expect(pr.audit_receipt).toMatchObject({ tool: 'full_report', ruleset_version: '2026.12', package_version: '1.2.3' })
    expect(t).toContain('Calling a paid tool without a license is free and safe')
    // Solo datos públicos.
    expect(t).not.toMatch(/polar_(oat|pat|at)_/i)
  })

  it('SKILL.md tiene frontmatter válido y su carpeta se llama como la skill', () => {
    const s = read('skills/ax-demo-server/SKILL.md')
    const front = s.split('---')[1] ?? ''
    expect(front).toMatch(/^name: ax-demo-server$/m)
    expect(front).toMatch(/^description: ".+"$/m)
    const desc = JSON.parse(/^description: (".+")$/m.exec(front)![1]!) as string
    expect(desc).toContain('Use it when the user asks: "¿De qué dominio es esta URL?" "Which domain does this link point to?"')
    expect(desc.length).toBeLessThanOrEqual(1024)
    expect(s).toContain('`npm view ax-demo-server readme`')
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

describe('descripción de SKILL.md', () => {
  it('mete los problemas enteros que caben, sin pasar de 1024 y sin perder herramientas ni precio', () => {
    const config = parseConfig(JSON.parse(readFileSync(join(FIXTURE, 'ax.config.json'), 'utf8')))
    const many = Array.from({ length: 10 }, (_, i) => `Problem number ${i} ${'x'.repeat(150)}?`)
    const tools: ToolInfo[] = [
      { name: 'a', tier: 'free', description: 'A.', inputSchema: {}, example: {}, problems: many },
      { name: 'b', tier: 'paid', description: 'B.', inputSchema: {}, example: {}, problems: [many[0]!.toUpperCase()] },
    ]
    const d = skillDescription(config, tools)
    expect(d.length).toBeLessThanOrEqual(1024)
    expect(d).toContain('"Problem number 0')
    expect(d).not.toContain('Problem number 9')
    expect(d).toMatch(/\(tools: a, b\)\. Paid: b \(4\.50 EUR, one-time, via Polar, test mode\); .+checkout link\.$/)
    // Ningún problema cortado a medias.
    expect((d.match(/"/g) ?? []).length % 2).toBe(0)
  })
})

describe('aviso de pagos de prueba', () => {
  const paid = [{ tier: 'free' as const }, { tier: 'paid' as const }]
  it('solo aparece con herramientas de pago y Polar sandbox', () => {
    expect(testPaymentsNotice({ provider: 'polar', sandbox: true }, paid)).toMatch(/^DEMO WITH TEST PAYMENTS/)
    expect(testPaymentsNotice({ provider: 'polar', sandbox: false }, paid)).toBeUndefined()
    expect(testPaymentsNotice(undefined, paid)).toBeUndefined()
    expect(testPaymentsNotice({ provider: 'polar', sandbox: true }, [{ tier: 'free' }])).toBeUndefined()
  })
})
