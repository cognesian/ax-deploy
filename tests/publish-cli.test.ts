// `ax-deploy publish` de punta a punta: lo que ve el constructor y el código de salida. Se ejecuta el comando entero con
// un `npm` y un `mcp-publisher` falsos, los únicos que hay en el PATH: es imposible que publique nada. Sin red.
// Las respuestas de npm 11 y 12 son reales (fixtures/npm-responses.2027-01-02.json).
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { cp, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RunResult } from '../src/cli/publish.js'

const fake = vi.hoisted(() => ({ outDir: '', home: '' }))
// Cambiar HOME no basta: en los hilos de vitest, homedir() sigue dando la carpeta real y se miraría la sesión de verdad.
vi.mock('node:os', async (original) => ({ ...(await original<typeof import('node:os')>()), homedir: () => fake.home }))
vi.mock('../src/cli/test.js', () => ({
  formatTestReport: () => '',
  testServer: async () => ({
    ok: true, serverFile: `${fake.outDir}/server.js`, checks: [], tools: [{ tool: 'quick_scan', tier: 'free', status: 'ok', detail: '' }],
  }),
}))

type NpmCase = 'versionExiste' | 'versionNoExiste' | 'paqueteNoExiste' | 'sinConexion' | 'whoamiSinConexion' | 'ensayo' | 'ensayoVersionRepetida'
const NPM = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', 'npm-responses.2027-01-02.json'), 'utf8')) as Record<string, Record<NpmCase, RunResult>>
const npm = (version: string, c: NpmCase) => NPM[version]![c]
const NPM_VERSIONS = ['11.8.0', '12.2.3']

const VIEW = 'npm view ax-demo-server@1.2.3 version --json'
const PACK = 'npm publish --dry-run --json --access public'
const NPM_PUBLISH = 'npm publish --access public'
const MCP_PUBLISH = 'mcp-publisher publish server.json'
const done: RunResult = { code: 0, stdout: '', stderr: '' }
const failed: RunResult = { code: 1, stdout: '', stderr: '' }
/** mcp-publisher escribe su versión por stderr, con la fecha delante. */
const publisherVersion = (v: string): RunResult => ({ ...done, stderr: `2027/01/02 11:24:49 mcp-publisher ${v} (commit: Homebrew)\n` })

const saved = { argv: process.argv, env: { ...process.env }, stdin: process.stdin.isTTY, exitCode: process.exitCode }
const setTTY = (v: boolean) => Object.defineProperty(process.stdin, 'isTTY', { value: v, configurable: true })
beforeEach(() => setTTY(false))
afterEach(() => {
  process.argv = saved.argv
  process.env = { ...saved.env }
  process.exitCode = saved.exitCode
  setTTY(saved.stdin)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

interface Scenario {
  over?: Record<string, RunResult>
  /** Respuesta de GitHub a «¿qué tipo de cuenta es?». Sin ella, no hay conexión. */
  github?: { status: number; body: unknown }
  args?: string[]
  folder?: string
  /** false: mcp-publisher no tiene sesión guardada. */
  session?: boolean
}

async function runCli({ over = {}, github, args = ['--confirm'], folder = 'proyecto', session = true }: Scenario) {
  const root = await mkdtemp(join(tmpdir(), 'ax-publish-'))
  const cwd = join(root, folder)
  await cp(join(import.meta.dirname, 'fixtures', 'demo'), cwd, { recursive: true })
  fake.outDir = join(cwd, 'salida')
  mkdirSync(fake.outDir)

  const answers: Record<string, RunResult> = {
    'npm whoami': { ...done, stdout: 'constructor\n' },
    [VIEW]: npm('11.8.0', 'versionNoExiste'),
    [PACK]: npm('11.8.0', 'ensayo'),
    'mcp-publisher --help': done,
    'mcp-publisher --version': publisherVersion('1.8.41'),
    'mcp-publisher validate server.json': done,
    [NPM_PUBLISH]: done,
    [MCP_PUBLISH]: done,
    ...over,
  }
  const bin = join(root, 'bin')
  mkdirSync(bin)
  writeFileSync(join(root, 'answers.json'), JSON.stringify(answers))
  const callsFile = join(root, 'calls.txt')
  for (const name of ['npm', 'mcp-publisher']) {
    writeFileSync(
      join(bin, name),
      `#!${process.execPath}
const fs = require('node:fs')
const key = [${JSON.stringify(name)}, ...process.argv.slice(2)].join(' ')
fs.appendFileSync(${JSON.stringify(callsFile)}, key + '\\n')
const a = JSON.parse(fs.readFileSync(${JSON.stringify(join(root, 'answers.json'))}, 'utf8'))[key]
if (!a) process.exit(99)
process.stdout.write(a.stdout)
process.stderr.write(a.stderr)
process.exitCode = a.code
`,
    )
    chmodSync(join(bin, name), 0o755)
  }
  // La sesión del registro: basta con que el archivo exista.
  const sessionDir = join(root, '.config', 'mcp-publisher')
  mkdirSync(sessionDir, { recursive: true })
  if (session) writeFileSync(join(sessionDir, 'token.json'), '')

  const urls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url)
    if (!github) throw new TypeError('fetch failed')
    return new Response(JSON.stringify(github.body), { status: github.status })
  })
  process.env.PATH = bin
  fake.home = root
  process.argv = [process.execPath, 'ax-deploy', 'publish', '--cwd', cwd, ...args]
  process.exitCode = undefined
  const out: string[] = []
  vi.spyOn(console, 'log').mockImplementation((s: string) => void out.push(s))
  vi.spyOn(console, 'error').mockImplementation((s: string) => void out.push(s))

  vi.resetModules()
  await import('../src/cli/index.js')
  await vi.waitFor(() => expect(out.length).toBeGreaterThan(0), { timeout: 20_000, interval: 10 })
  await new Promise((r) => setTimeout(r, 20))
  const calls = existsSync(callsFile) ? readFileSync(callsFile, 'utf8').trim().split('\n') : []
  return { text: out.join('\n'), exitCode: process.exitCode ?? 0, calls, urls, outDir: fake.outDir }
}

const USER = { status: 200, body: { type: 'User' } }
const ORG = { status: 200, body: { type: 'Organization' } }
const registryFails = { [MCP_PUBLISH]: failed }
/** Líneas que son un comando para copiar. */
const commandsIn = (text: string) => text.split('\n').filter((l) => l.startsWith('       ')).map((l) => l.trim())
const WAIT = 'mcp-publisher wait-for-npm --timeout 20m server.json'
const LOGIN = 'mcp-publisher login github'
const ORG_LOGIN = 'read -rs MCP_GITHUB_TOKEN && export MCP_GITHUB_TOKEN && mcp-publisher login github; unset MCP_GITHUB_TOKEN'

describe('publish: npm va bien y el registro falla', () => {
  it('cuenta personal: dice qué se publicó, qué falta y cómo terminar, y sale con código 1', async () => {
    const r = await runCli({ over: registryFails, github: USER })
    expect(r.text).toContain('✔ npm publish: ax-demo-server@1.2.3 publicado en npm')
    expect(r.text).toContain('✖ mcp-publisher publish: falló')
    expect(r.text).toContain('Publicado en npm; falta el registro. No subas la versión')
    expect(r.text).not.toMatch(/no se ha publicado nada/i)
    expect(r.exitCode).toBe(1)
    expect(commandsIn(r.text)).toEqual([`cd '${r.outDir}'`, WAIT, LOGIN, MCP_PUBLISH])
    expect(r.text).toContain('como cognesian')
    expect(r.text).not.toContain('organización')
    expect(r.urls).toEqual(['https://api.github.com/users/cognesian'])
  })

  it('organización: la vía del token, sin que la clave se vea ni quede en el historial', async () => {
    const r = await runCli({ over: registryFails, github: ORG })
    expect(commandsIn(r.text)).toEqual([`cd '${r.outDir}'`, WAIT, ORG_LOGIN, MCP_PUBLISH])
    expect(r.text).toMatch(/"cognesian" es una organización: .*Owner.*interactivo no sirve.*read:org/)
    expect(r.text).toContain('no la escribas en un chat')
    expect(r.text).not.toContain('--token')
    expect(r.exitCode).toBe(1)
  })

  it.each([
    ['sin conexión con GitHub', undefined],
    ['GitHub limita las consultas', { status: 403, body: { message: 'API rate limit exceeded' } }],
    ['la cuenta no existe', { status: 404, body: {} }],
    ['tipo que no conocemos', { status: 200, body: { type: 'Bot' } }],
  ])('tipo de cuenta desconocido (%s): muestra las dos vías', async (_, github) => {
    const r = await runCli({ over: registryFails, ...(github ? { github } : {}) })
    expect(r.text).toContain('No se pudo saber si "cognesian" es una cuenta personal o una organización')
    expect(commandsIn(r.text)).toEqual([`cd '${r.outDir}'`, WAIT, LOGIN, ORG_LOGIN, MCP_PUBLISH])
    expect(r.exitCode).toBe(1)
  })

  it('wait-for-npm existe desde mcp-publisher 1.8.29: con una anterior, primero actualizar', async () => {
    const old = await runCli({ over: { ...registryFails, 'mcp-publisher --version': publisherVersion('1.8.28') }, github: USER })
    expect(old.text).toContain('tienes la 1.8.28 y el paso siguiente necesita la 1.8.29')
    expect(commandsIn(old.text).slice(1, 3)).toEqual(['brew upgrade mcp-publisher', WAIT])
    const first = await runCli({ over: { ...registryFails, 'mcp-publisher --version': publisherVersion('1.8.29') }, github: USER })
    expect(first.text).not.toContain('brew upgrade')
    const unknown = await runCli({ over: { ...registryFails, 'mcp-publisher --version': done }, github: USER })
    expect(unknown.text).toContain('no se pudo leer su versión')
    expect(commandsIn(unknown.text).slice(1, 4)).toEqual(['mcp-publisher --version', 'brew upgrade mcp-publisher', WAIT])
  })

  it('la carpeta de salida es la real y se puede copiar aunque lleve espacios o apóstrofos', async () => {
    const r = await runCli({ over: registryFails, github: USER, folder: "mi proyecto d'Ana" })
    expect(r.outDir).toMatch(/mi proyecto d'Ana\/salida$/)
    expect(commandsIn(r.text)[0]).toBe(`cd '${r.outDir.replace("'", "'\\''")}'`)
  })
})

describe('publish: repetición de una organización sin sesión en el registro', () => {
  it('no propone el inicio de sesión interactivo, que no le sirve', async () => {
    const r = await runCli({ over: { [VIEW]: npm('11.8.0', 'versionExiste') }, github: ORG, session: false })
    expect(r.text).toContain('✖ sesión del registro MCP: no has iniciado sesión: mira los pasos del final')
    expect(commandsIn(r.text)).toEqual([`cd '${r.outDir}'`, WAIT, ORG_LOGIN, MCP_PUBLISH])
  })
})

describe('publish: falta la sesión del registro antes de publicar', () => {
  const first = async (github?: Scenario['github']) => {
    const r = await runCli({ session: false, ...(github ? { github } : {}) })
    expect(r.text).toContain('✖ sesión del registro MCP: no has iniciado sesión. La sesión dura 5 minutos: hazlo justo antes de publicar.')
    expect(r.calls).not.toContain(NPM_PUBLISH)
    expect(r.text).toMatch(/\nNo se ha publicado nada\.$/)
    expect(r.exitCode).toBe(1)
    return r
  }

  it('cuenta personal: el inicio de sesión interactivo', async () => {
    const r = await first(USER)
    expect(commandsIn(r.text)).toEqual([LOGIN])
    expect(r.text).toContain('como cognesian')
    expect(r.text).not.toContain('organización')
  })

  it('organización: la vía del token, no el inicio interactivo', async () => {
    const r = await first(ORG)
    expect(commandsIn(r.text)).toEqual([ORG_LOGIN])
    expect(r.text).toMatch(/"cognesian" es una organización: .*Owner.*interactivo no sirve.*read:org/)
  })

  it('tipo de cuenta desconocido: las dos vías', async () => {
    const r = await first()
    expect(commandsIn(r.text)).toEqual([LOGIN, ORG_LOGIN])
    expect(r.text).toContain('No se pudo saber si "cognesian" es una cuenta personal o una organización')
  })
})

describe('publish: npm falla', () => {
  it('avisa de que la versión puede haberse enviado antes, sin afirmarlo, no toca el registro y sale con código 1', async () => {
    const r = await runCli({ over: { [NPM_PUBLISH]: failed }, github: USER })
    expect(r.calls).not.toContain(MCP_PUBLISH)
    expect(r.text).toContain('✖ npm publish: npm publish falló')
    expect(r.text).toMatch(/No sabemos si es la causa, pero si ya enviaste esta versión hace unos minutos, puede estar en npm aunque aún no se vea/)
    expect(r.text).toMatch(/no subas la versión: espera unos minutos y repite "ax-deploy publish"/)
    expect(r.text).not.toMatch(/no se ha publicado nada/i)
    expect(r.text).toMatch(/\nLa publicación no se ha completado\.$/)
    expect(r.text).not.toContain('falta el registro.')
    expect(r.exitCode).toBe(1)
    expect(r.urls).toEqual([])
  })

})

describe('publish: lo que no cambia', () => {
  it('si todo va bien, sale con código 0 y no consulta GitHub', async () => {
    const r = await runCli({ github: USER })
    expect(r.calls.slice(-2)).toEqual([NPM_PUBLISH, MCP_PUBLISH])
    expect(r.text).toContain('✔ mcp-publisher publish: io.github.cognesian/ax-demo-server publicado')
    expect(r.exitCode).toBe(0)
    expect(r.urls).toEqual([])
  })
})

describe.each(NPM_VERSIONS)('publish con las respuestas reales de npm %s', (v) => {
  it('versión que ya está en npm: distingue publicación a medias y cambio nuevo, y no publica', async () => {
    const r = await runCli({ over: { [VIEW]: npm(v, 'versionExiste'), [PACK]: npm(v, 'ensayoVersionRepetida') }, github: USER })
    expect(r.text).toMatch(/ya existe en npm\. Si la publicación anterior se quedó a medias .*no subas la versión.* Si es un cambio nuevo, sube "version"/)
    expect(commandsIn(r.text)).toEqual([`cd '${r.outDir}'`, WAIT, LOGIN, MCP_PUBLISH])
    expect(r.text).not.toContain('npm publish --access public')
    expect(r.text).toMatch(/\nEsta vez no se ha publicado nada nuevo\.$/)
    expect(r.calls).not.toContain(NPM_PUBLISH)
    expect(r.calls).not.toContain(MCP_PUBLISH)
    expect(r.exitCode).toBe(1)
  })

  it('sin conexión: sale el error de red, no el aviso de Node, y no publica', async () => {
    const r = await runCli({ over: { 'npm whoami': npm(v, 'whoamiSinConexion'), [VIEW]: npm(v, 'sinConexion') } })
    expect(r.text).toContain('✖ versión en npm: no se pudo consultar npm: request to https://registry.npmjs.org/zod failed, reason: getaddrinfo ENOTFOUND')
    expect(r.text).toContain('✖ sesión de npm: no se pudo comprobar: request to https://registry.npmjs.org/-/whoami failed')
    expect(r.text).not.toContain('npm login')
    expect(r.text).not.toContain('does not support Node.js')
    expect(r.calls).not.toContain(NPM_PUBLISH)
    expect(r.exitCode).toBe(1)
  })

  it.each(['versionNoExiste', 'paqueteNoExiste'] as const)('%s: la versión está libre y el ensayo se entiende', async (c) => {
    const r = await runCli({ over: { [VIEW]: npm(v, c), [PACK]: npm(v, 'ensayo') }, args: ['--dry-run'] })
    expect(r.text).toContain('✔ versión en npm: ax-demo-server@1.2.3 está libre')
    expect(r.text).toContain('✔ paquete npm (ensayo): 3 archivos: package.json, server.js, server.json')
    expect(r.text).toMatch(/Ensayo terminado: no se ha publicado nada\.$/)
    expect(r.calls).not.toContain(NPM_PUBLISH)
    expect(r.exitCode).toBe(0)
  })
})
