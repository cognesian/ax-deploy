// Tests de `ax-deploy doctor`. Usan un ejecutor falso y una red falsa: nunca llaman a npm, mcp-publisher, gh ni a
// ninguna web de verdad. Comprueban también las reglas de seguridad: solo comandos de estado, solo GET públicos sin
// credenciales, la sesión de mcp-publisher no se abre y ninguna salida de las herramientas llega al informe.
import { chmodSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { compareVersions, doctor, formatDoctorReport, type DoctorReport, type PublicFetch, type PublicResponse } from '../src/cli/doctor.js'
import type { RunResult, Runner } from '../src/cli/publish.js'

const SECRET = 'gho_FAKEsecret1234567890'
const NOW = new Date('2026-12-11T12:00:00Z')

interface ProjectOpts {
  config?: Record<string, unknown>
  license?: boolean
  readme?: boolean
  /** true: glama.json válido; texto: ese contenido tal cual. */
  glama?: boolean | string
  /** Texto del README.md (por defecto, uno que se presenta como «MCP server»). */
  readmeText?: string
  /** false: sin SECURITY.md en la raíz. */
  security?: boolean
}

const baseConfig = {
  name: 'mi-servidor',
  version: '0.2.0',
  description: 'Comprueba qué dominios externos reciben la IP de los visitantes de una web.',
  mcpName: 'io.github.ana/mi-servidor',
  license: 'MIT',
  repository: 'https://github.com/ana/mi-servidor',
}

/** Proyecto temporal con su propio `.git` (raíz del repositorio). */
async function project(o: ProjectOpts = {}): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'ax-doctor-'))
  mkdirSync(join(dir, '.git'))
  writeFileSync(join(dir, 'ax.config.json'), JSON.stringify(o.config ?? baseConfig))
  if (o.license ?? true) writeFileSync(join(dir, 'LICENSE'), 'MIT License\n')
  if (o.security ?? true) writeFileSync(join(dir, 'SECURITY.md'), '# Security policy\n')
  if (o.readme ?? true) writeFileSync(join(dir, 'README.md'), o.readmeText ?? '# mi-servidor\n\nMCP server que comprueba qué dominios reciben la IP de los visitantes.\n')
  if (o.glama) {
    const text = typeof o.glama === 'string' ? o.glama : '{"$schema":"https://glama.ai/mcp/schemas/server.json","maintainers":["ana"]}'
    writeFileSync(join(dir, 'glama.json'), text)
  }
  return dir
}

/** Sesión de mcp-publisher simulada: un archivo sin permiso de lectura (si doctor lo abriera, fallaría). */
async function sessionFile(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'ax-doctor-session-'))
  const file = join(dir, 'token.json')
  writeFileSync(file, `{"token":"${SECRET}"}`)
  chmodSync(file, 0o000)
  return file
}

function fakeRunner(over: Record<string, Partial<RunResult>> = {}) {
  const calls: string[] = []
  const answers: Record<string, RunResult> = {
    'npm whoami': { code: 0, stdout: 'ana\n', stderr: '' },
    'mcp-publisher --version': { code: 0, stdout: '', stderr: `2026/12/11 mcp-publisher 1.8.25 (commit: Homebrew) ${SECRET}` },
    'gh auth status --hostname github.com --active': {
      code: 0,
      stdout: `github.com\n  ✓ Logged in to github.com account ana (keyring)\n  - Token: ${SECRET}\n`,
      stderr: '',
    },
  }
  const runner: Runner = async (cmd, args) => {
    const key = [cmd, ...args].join(' ')
    calls.push(key)
    const a = answers[key]
    if (!a) throw new Error(`comando inesperado: ${key}`)
    return { ...a, ...over[key] }
  }
  return { runner, calls }
}

const ok = (body: unknown): PublicResponse => ({ status: 200, body })
const notFound: PublicResponse = { status: 404, body: { message: 'Not Found' } }

function fakeFetch(over: Record<string, PublicResponse> = {}) {
  const calls: { url: string; headers: Record<string, string> }[] = []
  const answers: Record<string, PublicResponse> = {
    'https://api.github.com/repos/ana/mi-servidor': ok({
      private: false, archived: false, owner: { type: 'User' }, license: { spdx_id: 'MIT' },
    }),
    'https://api.github.com/users/ana': ok({ type: 'User' }),
    'https://api.github.com/repos/modelcontextprotocol/registry/releases/latest': ok({ tag_name: 'v1.8.25' }),
    'https://registry.npmjs.org/mi-servidor': ok({
      'dist-tags': { latest: '0.1.0' }, versions: { '0.1.0': {} }, maintainers: [{ name: 'ana', email: 'x@example.com' }],
    }),
    'https://registry.modelcontextprotocol.io/v0.1/servers/io.github.ana%2Fmi-servidor/versions/latest': ok({
      server: { name: 'io.github.ana/mi-servidor', version: '0.1.0' },
    }),
  }
  const fetch: PublicFetch = async (url, headers) => {
    calls.push({ url, headers })
    const a = over[url] ?? answers[url]
    if (!a) throw new Error(`consulta inesperada: ${url}`)
    return a
  }
  return { fetch, calls }
}

const byId = (r: DoctorReport, id: string) => {
  const d = r.destinations.find((x) => x.id === id)
  if (!d) throw new Error(`falta el destino ${id}`)
  return d
}
const checkOf = (r: DoctorReport, id: string, name: string) => byId(r, id).checks.find((c) => c.name === name)

describe('doctor', () => {
  it('todo en orden: listo en cada destino, solo comandos de estado y solo GET públicos', async () => {
    const cwd = await project({ glama: true })
    const { runner, calls } = fakeRunner()
    const net = fakeFetch()
    const r = await doctor({ cwd, runner, fetch: net.fetch, publisherTokenFile: await sessionFile() })

    for (const id of ['npm', 'mcp-registry', 'glama', 'allmcps', 'hol', 'github-mcp', 'mcp-so']) {
      expect(byId(r, id).state, id).toBe('ready')
    }
    expect(r.destinations.map((d) => d.name)).toEqual([
      'npm', 'Official MCP Registry', 'Glama', 'AllMCPs', 'HOL Plugins', 'GitHub MCP Registry', 'mcp.so',
    ])
    expect(r.covered).toEqual({ names: ['MCPfinder', 'PulseMCP', 'mcp-marketplace.io'], published: true })
    expect(checkOf(r, 'npm', 'nombre en npm')?.detail).toMatch(/es tuyo/)
    expect(checkOf(r, 'mcp-registry', 'mcp-publisher')?.detail).toMatch(/1\.8\.25 \(la última\)/)
    expect(checkOf(r, 'mcp-registry', 'sesión de mcp-publisher')?.status).toBe('ok')
    expect(checkOf(r, 'hol', 'GitHub CLI (gh)')?.detail).toMatch(/como ana/)

    // Solo comandos de estado; nada que publique, inicie sesión o cambie algo.
    expect([...calls].sort()).toEqual(['gh auth status --hostname github.com --active', 'mcp-publisher --version', 'npm whoami'])
    // Solo hosts públicos conocidos y sin credenciales.
    for (const c of net.calls) {
      expect(new URL(c.url).hostname).toMatch(/^(api\.github\.com|registry\.npmjs\.org|registry\.modelcontextprotocol\.io)$/)
      expect(Object.keys(c.headers).map((h) => h.toLowerCase())).not.toContain('authorization')
    }
    // Repo y espacio de nombres del mismo dueño: no hace falta consultar /users (ahorra límite de GitHub).
    expect(net.calls.map((c) => c.url)).not.toContain('https://api.github.com/users/ana')
    // Nada de las salidas de las herramientas (ni la sesión) aparece en el informe.
    const text = formatDoctorReport(r)
    expect(text).not.toContain(SECRET)
    // Resumen: «listo» solo si no queda nada; si queda un paso del constructor (•), «requisitos OK · falta tu paso».
    const summary = text.slice(text.indexOf('Resumen'))
    expect(summary).toMatch(/npm {20}✔ listo$/m)
    expect(summary).toMatch(/Official MCP Registry {2}✔ listo$/m)
    for (const name of ['Glama', 'AllMCPs', 'HOL Plugins', 'GitHub MCP Registry', 'mcp.so']) {
      expect(summary).toMatch(new RegExp(`^  ${name.replace('.', '\\.')} +✔ requisitos OK · falta tu paso$`, 'm'))
    }
  })

  it('proyecto sin nada: dice qué falta y cómo conseguirlo', async () => {
    const { repository: _r, license: _l, ...config } = baseConfig
    const cwd = await project({ config, license: false, readme: false })
    const { runner } = fakeRunner({
      'npm whoami': { code: 1, stdout: '', stderr: 'npm error code ENEEDAUTH' },
      'mcp-publisher --version': { code: 127, stdout: '', stderr: '' },
      'gh auth status --hostname github.com --active': { code: 127, stdout: '', stderr: '' },
    })
    const { fetch } = fakeFetch({
      'https://registry.npmjs.org/mi-servidor': notFound,
      'https://registry.modelcontextprotocol.io/v0.1/servers/io.github.ana%2Fmi-servidor/versions/latest': notFound,
    })
    const r = await doctor({ cwd, runner, fetch, publisherTokenFile: join(cwd, 'no-existe.json'), now: NOW })

    expect(checkOf(r, 'npm', 'sesión de npm')).toMatchObject({ status: 'fail', detail: expect.stringMatching(/npm login/) })
    expect(checkOf(r, 'npm', 'nombre en npm')).toMatchObject({ status: 'ok', detail: expect.stringMatching(/libre/) })
    expect(checkOf(r, 'mcp-registry', 'mcp-publisher')).toMatchObject({ status: 'fail', detail: expect.stringMatching(/brew install mcp-publisher/) })
    expect(checkOf(r, 'mcp-registry', 'sesión de mcp-publisher')).toMatchObject({ status: 'manual', detail: expect.stringMatching(/no hay sesión/) })
    expect(checkOf(r, 'glama', 'repositorio público en GitHub')).toMatchObject({ status: 'fail', detail: expect.stringMatching(/"repository"/) })
    expect(checkOf(r, 'glama', 'licencia en package.json')?.status).toBe('fail')
    expect(checkOf(r, 'glama', 'archivo LICENSE')?.status).toBe('fail')
    expect(checkOf(r, 'glama', 'README del repositorio')?.status).toBe('fail')
    expect(checkOf(r, 'github-mcp', 'publicado en el Official MCP Registry')).toMatchObject({ status: 'fail', detail: expect.stringMatching(/ax-deploy publish/) })
    expect(checkOf(r, 'hol', 'GitHub CLI (gh)')).toMatchObject({ status: 'manual', detail: expect.stringMatching(/web de GitHub/) })
    for (const id of ['npm', 'mcp-registry', 'glama', 'allmcps', 'hol', 'github-mcp', 'mcp-so']) expect(byId(r, id).state, id).toBe('missing')
    expect(r.covered.published).toBe(false)
    const text = formatDoctorReport(r)
    expect(text).toMatch(/Resumen/)
    expect(text).toMatch(/aparecerás cuando publiques en el registro/)
    expect(text).toMatch(/doctor no ha cambiado nada/)
  })

  it('repositorio y espacio de nombres de una organización: glama.json obligatorio y aviso de Owner', async () => {
    const config = { ...baseConfig, mcpName: 'io.github.acme/mi-servidor', repository: 'https://github.com/acme/mi-servidor' }
    const cwd = await project({ config })
    const { runner } = fakeRunner()
    const { fetch } = fakeFetch({
      'https://api.github.com/repos/acme/mi-servidor': ok({ private: false, archived: false, owner: { type: 'Organization' }, license: { spdx_id: 'MIT' } }),
      'https://registry.modelcontextprotocol.io/v0.1/servers/io.github.acme%2Fmi-servidor/versions/latest': notFound,
    })
    const r = await doctor({ cwd, runner, fetch, publisherTokenFile: join(cwd, 'no-existe.json'), now: NOW })
    expect(checkOf(r, 'glama', 'glama.json')).toMatchObject({ status: 'fail', detail: expect.stringMatching(/organización.*"maintainers".*ax-dist\/altas\/glama\.json/) })
    expect(checkOf(r, 'mcp-registry', 'espacio de nombres io.github.acme')).toMatchObject({ status: 'manual', detail: expect.stringMatching(/Owner.*read:org/) })
  })

  it('cuenta personal sin glama.json: solo recomendado; mcpName y repo de dueños distintos: aviso', async () => {
    const config = { ...baseConfig, repository: 'https://github.com/otra/mi-servidor' }
    const cwd = await project({ config })
    const { runner } = fakeRunner()
    const { fetch, calls } = fakeFetch({
      'https://api.github.com/repos/otra/mi-servidor': ok({ private: false, archived: false, owner: { type: 'User' }, license: { spdx_id: 'MIT' } }),
    })
    const r = await doctor({ cwd, runner, fetch, now: NOW })
    expect(checkOf(r, 'glama', 'glama.json')?.status).toBe('warn')
    expect(checkOf(r, 'mcp-registry', 'mcpName y repositorio')?.status).toBe('warn')
    expect(calls.map((c) => c.url)).toContain('https://api.github.com/users/ana')
  })

  it('glama.json que no sirve: aviso en cuenta personal, falta en organización', async () => {
    const personal = await doctor({ cwd: await project({ glama: '{}' }), runner: fakeRunner().runner, fetch: fakeFetch().fetch, now: NOW })
    expect(checkOf(personal, 'glama', 'glama.json')).toMatchObject({ status: 'warn', detail: expect.stringMatching(/falta "maintainers"/) })

    const config = { ...baseConfig, maintainers: ['ana'], repository: 'https://github.com/acme/mi-servidor' }
    const { fetch } = fakeFetch({
      'https://api.github.com/repos/acme/mi-servidor': ok({ private: false, archived: false, owner: { type: 'Organization' }, license: { spdx_id: 'MIT' } }),
    })
    const org = await doctor({ cwd: await project({ config, glama: 'no es json' }), runner: fakeRunner().runner, fetch, now: NOW })
    expect(checkOf(org, 'glama', 'glama.json')).toMatchObject({ status: 'fail', detail: expect.stringMatching(/no es JSON válido.*"ax-deploy build" lo deja en ax-dist\/altas\/glama\.json/) })
  })

  it('con avisos y un paso del constructor: el resumen dice las dos cosas', async () => {
    const cwd = await project()
    const r = await doctor({ cwd, runner: fakeRunner().runner, fetch: fakeFetch().fetch, now: NOW })
    expect(byId(r, 'glama').state).toBe('warnings')
    expect(formatDoctorReport(r)).toMatch(/^  Glama +⚠ requisitos OK, con avisos: glama\.json · falta tu paso$/m)
  })

  it('mcp-publisher antiguo o desactualizado', async () => {
    const cwd = await project({ glama: true })
    const old = await doctor({
      cwd, now: NOW, fetch: fakeFetch().fetch,
      runner: fakeRunner({ 'mcp-publisher --version': { stderr: 'mcp-publisher 1.7.5 (commit: x)' } }).runner,
    })
    expect(checkOf(old, 'mcp-registry', 'mcp-publisher')).toMatchObject({ status: 'fail', detail: expect.stringMatching(/invalid audience/) })
    const behind = await doctor({
      cwd, now: NOW, fetch: fakeFetch().fetch,
      runner: fakeRunner({ 'mcp-publisher --version': { stderr: 'mcp-publisher 1.8.21 (commit: x)' } }).runner,
    })
    expect(checkOf(behind, 'mcp-registry', 'mcp-publisher')).toMatchObject({ status: 'warn', detail: expect.stringMatching(/1\.8\.21; la última es 1\.8\.25: brew upgrade/) })
  })

  it('sesión de mcp-publisher caducada (más de 5 minutos)', async () => {
    const cwd = await project({ glama: true })
    const file = await sessionFile()
    const r = await doctor({ cwd, runner: fakeRunner().runner, fetch: fakeFetch().fetch, publisherTokenFile: file, now: new Date(Date.now() + 6 * 60_000) })
    expect(checkOf(r, 'mcp-registry', 'sesión de mcp-publisher')).toMatchObject({ status: 'manual', detail: expect.stringMatching(/caducado/) })
  })

  it('nombre de npm de otra persona y versiones ya publicadas', async () => {
    const cwd = await project({ glama: true })
    const { fetch } = fakeFetch({
      'https://registry.npmjs.org/mi-servidor': ok({ 'dist-tags': { latest: '0.2.0' }, versions: { '0.2.0': {} }, maintainers: [{ name: 'pepe' }] }),
      'https://registry.modelcontextprotocol.io/v0.1/servers/io.github.ana%2Fmi-servidor/versions/latest': ok({ server: { version: '0.2.0' } }),
    })
    const r = await doctor({ cwd, runner: fakeRunner().runner, fetch, now: NOW })
    expect(checkOf(r, 'npm', 'nombre en npm')).toMatchObject({ status: 'fail', detail: expect.stringMatching(/pepe/) })
    expect(checkOf(r, 'npm', 'versión')).toMatchObject({ status: 'warn', detail: expect.stringMatching(/sube "version"/) })
    expect(checkOf(r, 'mcp-registry', 'estado en el registro')?.status).toBe('warn')
  })

  it('licencia no reconocida por GitHub o distinta de la declarada; repo privado o inexistente', async () => {
    const cwd = await project({ glama: true })
    const repoUrl = 'https://api.github.com/repos/ana/mi-servidor'
    const repo = (license: unknown) => ok({ private: false, archived: false, owner: { type: 'User' }, license })
    const run = (res: PublicResponse) => doctor({ cwd, runner: fakeRunner().runner, fetch: fakeFetch({ [repoUrl]: res }).fetch, now: NOW })

    expect(checkOf(await run(repo({ spdx_id: 'NOASSERTION' })), 'glama', 'licencia reconocida por GitHub')?.status).toBe('fail')
    expect(checkOf(await run(repo(null)), 'glama', 'licencia reconocida por GitHub')?.status).toBe('fail')
    expect(checkOf(await run(repo({ spdx_id: 'Apache-2.0' })), 'glama', 'licencia reconocida por GitHub')).toMatchObject({
      status: 'warn', detail: expect.stringMatching(/Apache-2\.0.*MIT/),
    })
    const hidden = await run(notFound)
    expect(checkOf(hidden, 'mcp-so', 'repositorio público en GitHub')).toMatchObject({ status: 'fail', detail: expect.stringMatching(/privado/) })
  })

  it('sin red o con el límite de GitHub agotado: avisa, no falla', async () => {
    const cwd = await project({ glama: true })
    const down: PublicFetch = async () => ({ status: 0, body: undefined })
    const r = await doctor({ cwd, runner: fakeRunner().runner, fetch: down, now: NOW })
    expect(checkOf(r, 'glama', 'repositorio público en GitHub')).toMatchObject({ status: 'warn', detail: expect.stringMatching(/sin conexión/) })
    expect(checkOf(r, 'npm', 'nombre en npm')?.status).toBe('warn')
    expect(checkOf(r, 'mcp-registry', 'mcp-publisher')?.status).toBe('ok')

    const limited: PublicFetch = async () => ({ status: 403, body: { message: 'API rate limit exceeded' }, rateLimited: true })
    const r2 = await doctor({ cwd, runner: fakeRunner().runner, fetch: limited, now: NOW })
    expect(checkOf(r2, 'glama', 'repositorio público en GitHub')?.detail).toMatch(/60 por hora/)
  })

  it('AllMCPs: avisa si la descripción no tiene la longitud recomendada (40–220)', async () => {
    const cwd = await project({ config: { ...baseConfig, description: 'Demasiado corta.' }, glama: true })
    const r = await doctor({ cwd, runner: fakeRunner().runner, fetch: fakeFetch().fetch, now: NOW })
    expect(checkOf(r, 'allmcps', 'descripción')).toMatchObject({ status: 'warn', detail: expect.stringMatching(/recomienda 40–220/) })
    expect(checkOf(r, 'allmcps', 'alta')?.detail).toMatch(/ax-deploy allmcps.*no lo guarda/)
  })

  describe('versión que ya está en npm', () => {
    const LATEST = 'https://registry.modelcontextprotocol.io/v0.1/servers/io.github.ana%2Fmi-servidor/versions/latest'
    const EXACT = 'https://registry.modelcontextprotocol.io/v0.1/servers/io.github.ana%2Fmi-servidor/versions/0.2.0?include_deleted=true'
    const inNpm = (owner = 'ana') => ({
      'https://registry.npmjs.org/mi-servidor': ok({ 'dist-tags': { latest: '0.2.0' }, versions: { '0.1.0': {}, '0.2.0': {} }, maintainers: [{ name: owner }] }),
    })
    const latest = (version: string) => ok({ server: { name: 'io.github.ana/mi-servidor', version } })
    const down: PublicResponse = { status: 0, body: undefined }
    const run = async (over: Record<string, PublicResponse>, commands: Parameters<typeof fakeRunner>[0] = {}) => {
      const r = await doctor({ cwd: await project(), runner: fakeRunner(commands).runner, fetch: fakeFetch(over).fetch, now: NOW })
      return { npm: checkOf(r, 'npm', 'versión')!, registry: checkOf(r, 'mcp-registry', 'estado en el registro')! }
    }

    it.each([
      ['el registro tiene otra anterior', { [LATEST]: latest('0.1.0'), [EXACT]: notFound }],
      ['el servidor aún no está en el registro', { [LATEST]: notFound, [EXACT]: notFound }],
    ])('falta en el registro (%s): no subir la versión, terminar el registro', async (_, over) => {
      const r = await run({ ...inNpm(), ...over })
      expect(r.npm.status).toBe('warn')
      expect(r.npm.detail).toMatch(/0\.2\.0 ya está en npm, pero falta en el registro MCP: no subas la versión.*"ax-deploy publish"/)
      expect(r.registry.status).toBe('warn')
      expect(r.registry.detail).toMatch(/^falta la 0\.2\.0.*ya está en npm: no subas la versión/)
      expect(r.npm.detail + r.registry.detail).not.toContain('sube "version"')
    })

    it.each([
      ['es la última', { [LATEST]: latest('0.2.0') }],
      ['hay otra más nueva', { [LATEST]: latest('0.3.0'), [EXACT]: latest('0.2.0') }],
    ])('está en los dos (%s): subir la versión para publicar otra', async (_, over) => {
      const r = await run({ ...inNpm(), ...over })
      expect(r.npm.detail).toMatch(/0\.2\.0 ya está publicada: sube "version"/)
      expect(r.registry.detail).toMatch(/0\.2\.0 ya está publicada: sube "version"/)
    })

    it.each([
      ['no contesta nada', { [LATEST]: down }],
      ['no contesta por esa versión', { [LATEST]: latest('0.1.0'), [EXACT]: down }],
      ['no contesta por esa versión y el servidor no aparece', { [LATEST]: notFound, [EXACT]: down }],
    ])('no se pudo consultar el registro (%s): lo dice, sin adivinar', async (_, over) => {
      const r = await run({ ...inNpm(), ...over })
      expect(r.npm.detail).toMatch(/ya está en npm\. No se pudo consultar si también está en el registro MCP: sin respuesta/)
      expect(r.registry).toMatchObject({ status: 'warn', detail: expect.stringMatching(/no se pudo consultar.*sin respuesta/) })
      expect(r.npm.detail + r.registry.detail).not.toMatch(/sube "version"|falta/)
    })

    it('sin sesión de npm no se sabe de quién es el paquete: el consejo es condicional', async () => {
      const r = await run({ ...inNpm('pepe'), [LATEST]: notFound, [EXACT]: notFound }, { 'npm whoami': { code: 1, stdout: '' } })
      for (const c of [r.npm, r.registry]) expect(c.detail).toContain('si el paquete es tuyo, no subas la versión, termina el registro')
    })

    it('si el paquete de npm es de otra persona, no dice que termine el registro', async () => {
      const r = await run({ ...inNpm('pepe'), [LATEST]: notFound })
      expect(r.npm.detail + r.registry.detail).not.toContain('termina el registro')
    })
  })

  it('compara versiones', () => {
    expect(compareVersions('1.8.21', '1.8.25')).toBeLessThan(0)
    expect(compareVersions('v1.10.0', '1.9.9')).toBeGreaterThan(0)
    expect(compareVersions('1.7.6', '1.7.6')).toBe(0)
  })
})

describe('doctor · repositorio y requisitos de HOL (paso 3.4)', () => {
  it('herramienta en una subcarpeta del repositorio: aviso en cada directorio que lista el repositorio', async () => {
    const root = await project({ glama: true })
    const cwd = join(root, 'tools', 'mi-servidor')
    mkdirSync(cwd, { recursive: true })
    writeFileSync(join(cwd, 'ax.config.json'), JSON.stringify(baseConfig))
    const r = await doctor({ cwd, runner: fakeRunner().runner, fetch: fakeFetch().fetch, now: NOW })
    for (const id of ['glama', 'allmcps', 'hol', 'github-mcp', 'mcp-so']) {
      expect(checkOf(r, id, 'repositorio solo de la herramienta'), id).toMatchObject({
        status: 'warn',
        detail: expect.stringMatching(/subcarpeta "tools\/mi-servidor".*repositorio entero/),
      })
    }
    expect(checkOf(r, 'npm', 'repositorio solo de la herramienta')).toBeUndefined()
  })

  it('en la raíz del repositorio: bien', async () => {
    const r = await doctor({ cwd: await project({ glama: true }), runner: fakeRunner().runner, fetch: fakeFetch().fetch, now: NOW })
    expect(checkOf(r, 'hol', 'repositorio solo de la herramienta')?.status).toBe('ok')
  })

  it('HOL: README que no dice «MCP server» falla; descripción de varias frases avisa', async () => {
    const cwd = await project({
      glama: true,
      readmeText: '# mi-servidor\n\nUna herramienta.\n',
      config: { ...baseConfig, description: 'Comprueba dominios externos. Y dice cómo alojarlos en local.' },
    })
    const r = await doctor({ cwd, runner: fakeRunner().runner, fetch: fakeFetch().fetch, now: NOW })
    expect(checkOf(r, 'hol', 'README.md con «MCP server»')?.status).toBe('fail')
    expect(checkOf(r, 'hol', 'descripción de una frase')).toMatchObject({ status: 'warn', detail: expect.stringMatching(/2 frases/) })
    expect(checkOf(r, 'hol', 'pull request')?.detail).toMatch(/ax-dist\/altas\/hol-plugins\.md/)
    expect(checkOf(r, 'github-mcp', 'petición de alta')?.detail).toMatch(/ax-dist\/altas\/github-mcp-registry\.md.*discussions\/1257/)
    expect(checkOf(r, 'mcp-so', 'cuenta de mcp.so')?.detail).toMatch(/ax-dist\/altas\/mcp-so\.md/)
  })

  it('HOL: avisa (sin bloquear) si faltan SECURITY.md o dependabot.yml, y no escribe nada', async () => {
    const cwd = await project({ glama: true, security: false })
    writeFileSync(join(cwd, 'package.json'), '{}')
    const before = readdirSync(cwd)
    const r = await doctor({ cwd, runner: fakeRunner().runner, fetch: fakeFetch().fetch, now: NOW })
    expect(byId(r, 'hol').state).toBe('warnings')
    expect(checkOf(r, 'hol', 'SECURITY.md')).toMatchObject({ status: 'warn', detail: expect.stringMatching(/3 puntos.*ax-dist\/altas\/repositorio\.md/) })
    expect(checkOf(r, 'hol', '.github/dependabot.yml')).toMatchObject({ status: 'warn', detail: expect.stringMatching(/3 puntos/) })
    expect(readdirSync(cwd)).toEqual(before)
  })
})
