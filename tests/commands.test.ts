// Tests de init, test y publish. `publish` se prueba con un ejecutor falso: estos tests nunca llaman a npm ni a
// mcp-publisher de verdad, así que es imposible que publiquen nada.
import { readFileSync, symlinkSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { configFromAnswers, writeInitFiles, type InitAnswers } from '../src/cli/init.js'
import { publish, type RunResult, type Runner } from '../src/cli/publish.js'
import { estimateTokens, formatTestReport, testServer, type TestReport } from '../src/cli/test.js'

const ROOT = join(import.meta.dirname, '..')
const FIXTURE = join(import.meta.dirname, 'fixtures', 'demo')
const ORG = '3f2b8c1e-7a4d-4e9b-9c2a-1d5e6f7a8b9c'
const PRICE = { amount: 9, currency: 'USD' }

const answers: InitAnswers = { name: 'mi-servidor', description: 'Hace algo útil.', githubUser: 'cognesian' }

/** Proyecto temporal que puede resolver `zod` y `ax-deploy` (enlaza node_modules del repo). */
async function tempProject(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'ax-init-'))
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'), 'dir')
  return dir
}

describe('init', () => {
  it('convierte las respuestas en una configuración válida', () => {
    const c = configFromAnswers(answers)
    expect(c).toMatchObject({ name: 'mi-servidor', version: '0.1.0', mcpName: 'io.github.cognesian/mi-servidor', license: 'MIT' })
    expect(c.billing).toBeUndefined()
    const scoped = configFromAnswers({ ...answers, name: '@cognesian/mi-servidor' })
    expect(scoped.mcpName).toBe('io.github.cognesian/mi-servidor')
  })

  it('rechaza datos no válidos con un mensaje legible', () => {
    expect(() => configFromAnswers({ ...answers, name: 'Con Espacios' })).toThrow(/Nombre de paquete npm/)
    expect(() => configFromAnswers({ ...answers, description: 'x'.repeat(101) })).toThrow(/100/)
    expect(() =>
      configFromAnswers({ ...answers, polar: { organizationId: 'no-uuid', checkoutUrl: 'https://polar.sh/x', price: PRICE } }),
    ).toThrow(/organizationId/)
    expect(() =>
      configFromAnswers({
        ...answers,
        polar: { organizationId: ORG, checkoutUrl: 'https://polar.sh/x', price: { amount: 0, currency: 'USD' } },
      }),
    ).toThrow(/mayor que 0/)
  })

  it('escribe ax.config.json y la plantilla, y no sobrescribe sin --force', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ax-init-'))
    const polar = { organizationId: ORG, checkoutUrl: 'https://sandbox.polar.sh/checkout/x', sandbox: true, price: { amount: 9, currency: 'usd' } }
    const r = await writeInitFiles(dir, { ...answers, polar })
    expect(r.created).toEqual(['ax.config.json', 'ax.tools.ts'])
    const written = JSON.parse(readFileSync(join(dir, 'ax.config.json'), 'utf8'))
    expect(written).toEqual({
      name: 'mi-servidor',
      version: '0.1.0',
      description: 'Hace algo útil.',
      mcpName: 'io.github.cognesian/mi-servidor',
      license: 'MIT',
      billing: {
        provider: 'polar',
        organizationId: ORG,
        checkoutUrl: 'https://sandbox.polar.sh/checkout/x',
        sandbox: true,
        price: { amount: 9, currency: 'USD', type: 'one_time' },
      },
    })
    const template = readFileSync(join(dir, 'ax.tools.ts'), 'utf8')
    expect(template).toContain("tier: 'paid'")
    expect(template).toMatch(/^ +\/\/ value: '.+',$/m) // ejemplo comentado: nadie publica una promesa sin querer

    await expect(writeInitFiles(dir, answers)).rejects.toThrow(/ya existe/)
    await writeFile(join(dir, 'ax.tools.ts'), '// mío\n')
    const again = await writeInitFiles(dir, answers, { force: true })
    expect(again.kept).toEqual(['ax.tools.ts'])
    expect(readFileSync(join(dir, 'ax.tools.ts'), 'utf8')).toBe('// mío\n')
  })
})

describe('test', () => {
  it('un proyecto recién creado con init pasa la prueba (gratis y PAYMENT_REQUIRED)', async () => {
    const dir = await tempProject()
    const polar = { organizationId: ORG, checkoutUrl: 'https://sandbox.polar.sh/checkout/x', sandbox: true, price: PRICE }
    await writeInitFiles(dir, { ...answers, polar })
    const r = await testServer({ cwd: dir })
    expect(formatTestReport(r)).toContain('todo en verde')
    expect(r.ok).toBe(true)
    expect(r.tools.map((t) => [t.tool, t.tier, t.status])).toEqual([
      ['hello', 'free', 'ok'],
      ['full_greeting', 'paid', 'ok'],
    ])
    expect(r.tools[1]?.detail).toContain('PAYMENT_REQUIRED')
  }, 60_000)

  it('detecta una herramienta que falla con su ejemplo', async () => {
    const out = join(await mkdtemp(join(tmpdir(), 'ax-test-')), 'ax-dist')
    const r = await testServer({ cwd: FIXTURE, outDir: out })
    expect(r.ok).toBe(false)
    const byName = Object.fromEntries(r.tools.map((t) => [t.tool, t]))
    expect(byName.quick_scan?.status).toBe('ok')
    expect(byName.full_report?.status).toBe('ok')
    expect(byName.always_fails).toMatchObject({ status: 'fail', detail: expect.stringContaining('fallo controlado') })
  }, 60_000)

  it('estima tokens (~4 caracteres por token)', () => {
    expect(estimateTokens('x'.repeat(6000))).toBe(1500)
  })
})

// ---------- publish ----------

const okTest = (async () =>
  ({
    ok: true,
    serverFile: '/tmp/ax-fake/ax-dist/server.js',
    checks: [{ name: 'arranque', status: 'ok', detail: '' }],
    tools: [{ tool: 'quick_scan', tier: 'free', status: 'ok', detail: '' }],
  }) satisfies TestReport) as typeof testServer

const packJson = JSON.stringify({ id: 'ax-demo-server@1.2.3', size: 2048, files: [{ path: 'server.js' }, { path: 'server.json' }] })
const E404 = '{"error":{"code":"E404"}}'

/** Ejecutor falso: responde como npm y mcp-publisher cuando todo está bien, salvo lo que se sobrescriba. */
function fakeRunner(over: Record<string, Partial<RunResult>> = {}) {
  const calls: string[] = []
  const base: Record<string, RunResult> = {
    'npm whoami': { code: 0, stdout: 'armando\n', stderr: '' },
    'npm view ax-demo-server@1.2.3 version --json': { code: 1, stdout: E404, stderr: 'npm error code E404' },
    'npm publish --dry-run --json --access public': { code: 0, stdout: packJson, stderr: '' },
    'mcp-publisher --help': { code: 0, stdout: 'usage', stderr: '' },
    'mcp-publisher --version': { code: 0, stdout: '', stderr: 'mcp-publisher 1.8.41' },
    'mcp-publisher validate server.json': { code: 0, stdout: 'ok', stderr: '' },
    'npm publish --access public': { code: 0, stdout: '', stderr: '' },
    'mcp-publisher publish server.json': { code: 0, stdout: '', stderr: '' },
  }
  const runner: Runner = async (cmd, args) => {
    const key = [cmd, ...args].join(' ')
    calls.push(key)
    const r = base[key]
    if (!r) throw new Error(`comando inesperado: ${key}`)
    return { ...r, ...over[key] }
  }
  return { runner, calls }
}

/** GitHub falso: la cuenta es personal. */
const personalAccount = async () => ({ status: 200, body: { type: 'User' } })

/** Comandos que publican de verdad (no deben aparecer en un ensayo). */
const REAL = ['npm publish --access public', 'mcp-publisher publish server.json']
const tokenFile = FIXTURE + '/ax.config.json' // existe: simula sesión iniciada en mcp-publisher

describe('publish', () => {
  it('por defecto ensaya: comprueba todo, enseña el resumen y no publica', async () => {
    const { runner, calls } = fakeRunner()
    const r = await publish({ cwd: FIXTURE, runner, test: okTest, publisherTokenFile: tokenFile })
    expect(r.ready).toBe(true)
    expect(r.published).toBe(false)
    expect(calls.filter((c) => REAL.includes(c))).toEqual([])
    expect(r.summary).toContain('ax-demo-server@1.2.3')
    expect(r.summary).toContain('io.github.cognesian/ax-demo-server')
    expect(r.summary).toContain('2 archivos: server.js, server.json')
  })

  it('con --dry-run no publica ni pregunta, aunque haya --confirm', async () => {
    const { runner, calls } = fakeRunner()
    let asked = false
    const r = await publish({
      cwd: FIXTURE, runner, test: okTest, publisherTokenFile: tokenFile, dryRun: true, confirm: true,
      ask: async () => ((asked = true), true),
    })
    expect(r.published).toBe(false)
    expect(asked).toBe(false)
    expect(calls.filter((c) => REAL.includes(c))).toEqual([])
  })

  it('si el usuario dice que no, no publica', async () => {
    const { runner, calls } = fakeRunner()
    const r = await publish({ cwd: FIXTURE, runner, test: okTest, publisherTokenFile: tokenFile, ask: async () => false })
    expect(r.published).toBe(false)
    expect(calls.filter((c) => REAL.includes(c))).toEqual([])
  })

  it('no publica si algo falla, ni con --confirm', async () => {
    const cases: [Record<string, Partial<RunResult>>, RegExp][] = [
      [{ 'npm whoami': { code: 1, stdout: '' } }, /npm login/],
      [{ 'npm view ax-demo-server@1.2.3 version --json': { code: 0, stdout: '"1.2.3"' } }, /ya existe/],
      [{ 'mcp-publisher --help': { code: 127 } }, /brew install mcp-publisher/],
      [{ 'mcp-publisher validate server.json': { code: 1, stdout: 'description too long' } }, /description too long/],
    ]
    for (const [over, msg] of cases) {
      const { runner, calls } = fakeRunner(over)
      const r = await publish({ cwd: FIXTURE, runner, test: okTest, publisherTokenFile: tokenFile, confirm: true, fetch: personalAccount })
      expect(r.ready).toBe(false)
      expect(r.published).toBe(false)
      expect(r.summary).toMatch(msg)
      expect(calls.filter((c) => REAL.includes(c))).toEqual([])
    }
    // Sin sesión en mcp-publisher.
    const { runner, calls } = fakeRunner()
    const r = await publish({ cwd: FIXTURE, runner, test: okTest, publisherTokenFile: '/no/existe', confirm: true, fetch: personalAccount })
    expect(r.summary).toMatch(/mcp-publisher login github/)
    expect(calls.filter((c) => REAL.includes(c))).toEqual([])
    // Test en rojo.
    const failing = (async () => ({ ...(await okTest({ cwd: FIXTURE })), ok: false })) as typeof testServer
    const f = fakeRunner()
    const r2 = await publish({ cwd: FIXTURE, runner: f.runner, test: failing, publisherTokenFile: tokenFile, confirm: true })
    expect(r2.published).toBe(false)
    expect(f.calls.filter((c) => REAL.includes(c))).toEqual([])
  })

  it('con --confirm y todo en verde publica: primero npm y después el registro', async () => {
    const { runner, calls } = fakeRunner()
    const r = await publish({ cwd: FIXTURE, runner, test: okTest, publisherTokenFile: tokenFile, confirm: true })
    expect(r.published).toBe(true)
    expect(calls.filter((c) => REAL.includes(c))).toEqual(REAL)
  })

  it('si npm publish falla, no toca el registro MCP', async () => {
    const { runner, calls } = fakeRunner({ 'npm publish --access public': { code: 1 } })
    const r = await publish({ cwd: FIXTURE, runner, test: okTest, publisherTokenFile: tokenFile, ask: async () => true })
    expect(r.published).toBe(false)
    expect(calls).not.toContain('mcp-publisher publish server.json')
  })
})
