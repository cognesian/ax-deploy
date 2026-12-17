// Tests de `ax-deploy allmcps` (§12.3). Usan una red falsa: nunca se envía nada real a AllMCPs (y el `fetch` de
// verdad está bloqueado). El email es de prueba (dominio reservado example.com) y se comprueba que no aparece en el
// informe que devuelve `allmcps()`.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ALLMCPS_CATEGORIES_URL,
  ALLMCPS_SUBMIT_URL,
  allmcps,
  allmcpsDryRunText,
  findCategory,
  findListings,
  formatAllmcpsResult,
  listingSlug,
  parseCategories,
  type AllmcpsHttp,
  type HttpRequest,
  type HttpResponse,
} from '../src/cli/allmcps.js'

const EMAIL = 'constructora@example.com'
/** Lista real de categorías de AllMCPs, copiada el 2026-12-11 de GET /api/v1/categories. */
const CATEGORIES = JSON.parse(readFileSync(new URL('./fixtures/allmcps.categories.2026-12-11.json', import.meta.url), 'utf8')) as unknown

const baseConfig = {
  name: 'mi-servidor',
  version: '0.2.0',
  description: 'Comprueba qué dominios externos reciben la IP de los visitantes de una web.',
  mcpName: 'io.github.ana/mi-servidor',
  title: 'Mi Servidor',
  license: 'MIT',
  repository: 'https://github.com/ana/mi-servidor',
}

/** Proyecto temporal en la raíz de su propio repositorio git (o en una subcarpeta si `subdir`). */
async function project(config: Record<string, unknown> = baseConfig, subdir?: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'ax-allmcps-'))
  mkdirSync(join(root, '.git'))
  const dir = subdir ? join(root, subdir) : root
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'ax.config.json'), JSON.stringify(config))
  return dir
}

const SUBMIT_OK = {
  success: true,
  message: 'Submitted',
  id: 'ana-mi-servidor',
  name: 'Mi Servidor',
  url: 'https://github.com/ana/mi-servidor',
  category: '⚖️ Legal',
  status: 'pending',
  claim_url: 'https://allmcps.com/claim/ana-mi-servidor',
  badge_markdown: '[![AllMCPs](https://allmcps.com/api/badge/ana-mi-servidor)](https://allmcps.com/mcp/ana-mi-servidor)',
  email_confirmation_required: true,
}

/** Red falsa: GET de categorías y POST de alta con las respuestas indicadas. Guarda cada petición. */
function fakeHttp(over: { categories?: HttpResponse; submit?: HttpResponse; get?: Record<string, HttpResponse> } = {}) {
  const calls: HttpRequest[] = []
  const http: AllmcpsHttp = async (req) => {
    calls.push(req)
    if (req.method === 'GET' && req.url === ALLMCPS_CATEGORIES_URL) return over.categories ?? { status: 200, body: CATEGORIES }
    if (req.method === 'POST' && req.url === ALLMCPS_SUBMIT_URL) return over.submit ?? { status: 200, body: SUBMIT_OK }
    const other = over.get?.[req.url.replace('https://allmcps.com/api/v1', '')]
    if (req.method === 'GET' && other) return other
    return { status: 404, body: { error: 'not_found', message: 'no existe' } }
  }
  return { http, calls, posts: () => calls.filter((c) => c.method === 'POST') }
}

const never = async (): Promise<never> => {
  throw new Error('no debería llamarse en el ensayo')
}

describe('ax-deploy allmcps', () => {
  beforeEach(() => {
    // Ninguna llamada a la red de verdad: si el código usara el fetch real, el test fallaría.
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.reject(new Error('red real bloqueada en los tests')))
  })
  afterEach(() => {
    expect(globalThis.fetch).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('ensayo por defecto: solo consulta las categorías, no pide el email ni envía nada', async () => {
    const net = fakeHttp()
    const r = await allmcps({ cwd: await project(), category: 'legal', http: net.http, askEmail: never, confirm: never })
    expect(r).toMatchObject({ sent: false, ready: true })
    expect(net.calls).toEqual([{ method: 'GET', url: ALLMCPS_CATEGORIES_URL }])
    expect(r.payload).toEqual({
      name: 'Mi Servidor',
      url: 'https://github.com/ana/mi-servidor',
      description: baseConfig.description,
      category: '⚖️ Legal',
      license: 'MIT',
    })
    expect(r.summary).toMatch(/Se enviaría exactamente esto/)
    expect(r.summary).toMatch(/email: +\(se te pedirá al enviar; no se guarda en ningún archivo\)/)
    expect(r.summary).toContain(ALLMCPS_SUBMIT_URL)
  })

  it('ensayo aunque se pida enviar si no está listo: sin categoría no pregunta nada', async () => {
    const net = fakeHttp()
    const r = await allmcps({ cwd: await project(), send: true, http: net.http, askEmail: never, confirm: never })
    expect(r.ready).toBe(false)
    expect(r.steps.find((s) => s.name === 'categoría')).toMatchObject({ status: 'fail', detail: expect.stringMatching(/--category/) })
    expect(net.posts()).toHaveLength(0)
    const text = allmcpsDryRunText(r)
    expect(text).toMatch(/Categorías de AllMCPs/)
    expect(text).toMatch(/legal +⚖️ Legal/)
  })

  it('categoría: acepta slug, etiqueta o nombre completo, sin distinguir mayúsculas; rechaza la que no existe', async () => {
    const cats = parseCategories(CATEGORIES)
    expect(cats).toHaveLength(54)
    for (const w of ['legal', 'Legal', '⚖️ Legal', '  LEGAL ']) expect(findCategory(cats, w)?.name).toBe('⚖️ Legal')
    expect(findCategory(cats, 'gdpr')).toBeUndefined()

    const net = fakeHttp()
    const r = await allmcps({ cwd: await project(), category: 'gdpr', http: net.http })
    expect(r.ready).toBe(false)
    expect(r.steps.find((s) => s.name === 'categoría')?.detail).toMatch(/"gdpr" no es una categoría/)
  })

  it('categoría: la elige el constructor de la lista si no la pasa', async () => {
    const net = fakeHttp()
    const choose = vi.fn(async () => 'security')
    const r = await allmcps({ cwd: await project(), chooseCategory: choose, http: net.http })
    expect(choose).toHaveBeenCalledOnce()
    expect(r.payload?.category).toBe('🔒 Security')
  })

  it('sin "repository" o con una URL que no es la raíz del repo: no se puede enviar', async () => {
    const { repository: _omit, ...noRepo } = baseConfig
    const r1 = await allmcps({ cwd: await project(noRepo), category: 'legal', http: fakeHttp().http })
    expect(r1.ready).toBe(false)
    expect(r1.steps.find((s) => s.name === 'url')?.detail).toMatch(/falta "repository"/)

    const r2 = await allmcps({
      cwd: await project({ ...baseConfig, repository: 'https://github.com/ana/mono/tree/main/mi-servidor' }),
      category: 'legal',
      http: fakeHttp().http,
    })
    expect(r2.ready).toBe(false)
    expect(r2.steps.find((s) => s.name === 'url')?.detail).toMatch(/no es la raíz/)
  })

  it('avisa (sin bloquear) de la descripción fuera de 40–220 y del repositorio compartido', async () => {
    const r = await allmcps({
      cwd: await project({ ...baseConfig, description: 'Demasiado corta.' }, 'examples/mi-servidor'),
      category: 'legal',
      http: fakeHttp().http,
    })
    expect(r.ready).toBe(true)
    expect(r.steps.find((s) => s.name === 'descripción')).toMatchObject({ status: 'warn', detail: expect.stringMatching(/recomienda 40–220/) })
    expect(r.steps.find((s) => s.name === 'repositorio solo de la herramienta')).toMatchObject({ status: 'warn', detail: expect.stringMatching(/examples\/mi-servidor/) })
  })

  it('sin conexión o con límite de consultas al leer las categorías: no se puede enviar', async () => {
    const r1 = await allmcps({ cwd: await project(), category: 'legal', http: fakeHttp({ categories: { status: 0, body: undefined } }).http })
    expect(r1.steps.find((s) => s.name === 'categoría')?.detail).toMatch(/sin conexión/)
    const r2 = await allmcps({ cwd: await project(), category: 'legal', http: fakeHttp({ categories: { status: 429, body: {} } }).http })
    expect(r2.steps.find((s) => s.name === 'categoría')?.detail).toMatch(/espera un minuto/)
    expect(r2.ready).toBe(false)
  })

  it('envío real: pide el email, enseña todo lo que se manda, espera el «sí» y muestra el enlace para reclamar', async () => {
    const net = fakeHttp()
    const askEmail = vi.fn(async (summary: string) => {
      expect(summary).toMatch(/Se enviaría exactamente esto/)
      return `  ${EMAIL} `
    })
    let shown = ''
    const confirm = vi.fn(async (s: string) => {
      shown = s
      return true
    })
    const r = await allmcps({ cwd: await project(), category: 'legal', send: true, askEmail, confirm, http: net.http })

    expect(confirm).toHaveBeenCalledOnce()
    for (const v of ['Mi Servidor', 'https://github.com/ana/mi-servidor', baseConfig.description, '⚖️ Legal', 'MIT', EMAIL]) {
      expect(shown).toContain(v)
    }
    expect(net.posts()).toEqual([
      {
        method: 'POST',
        url: 'https://allmcps.com/api/v1/submit',
        body: {
          name: 'Mi Servidor',
          url: 'https://github.com/ana/mi-servidor',
          description: baseConfig.description,
          category: '⚖️ Legal',
          license: 'MIT',
          email: EMAIL,
        },
      },
    ])
    expect(r).toMatchObject({ sent: true, result: { id: 'ana-mi-servidor', status: 'pending', claimUrl: SUBMIT_OK.claim_url, emailConfirmationRequired: true } })
    const out = formatAllmcpsResult(r)
    expect(out).toContain(`Reclama tu ficha (al verificarla, AllMCPs la aprueba): ${SUBMIT_OK.claim_url}`)
    expect(out).toMatch(/email de confirmación/)
    // El email no se guarda en el informe ni sale en el texto final.
    expect(JSON.stringify(r)).not.toContain(EMAIL)
    expect(out).not.toContain(EMAIL)
  })

  it('sin el «sí» del constructor no se envía nada', async () => {
    const net = fakeHttp()
    const r = await allmcps({ cwd: await project(), category: 'legal', send: true, askEmail: async () => EMAIL, confirm: async () => false, http: net.http })
    expect(r.sent).toBe(false)
    expect(net.posts()).toHaveLength(0)
    expect(r.steps.find((s) => s.name === 'envío')?.detail).toMatch(/no confirmado/)
    expect(JSON.stringify(r)).not.toContain(EMAIL)
  })

  it('email vacío o mal escrito: no pide el «sí» ni envía', async () => {
    for (const email of ['', 'sin-arroba', 'a@b']) {
      const net = fakeHttp()
      const r = await allmcps({ cwd: await project(), category: 'legal', send: true, askEmail: async () => email, confirm: never, http: net.http })
      expect(r.sent).toBe(false)
      expect(net.posts()).toHaveLength(0)
    }
  })

  it('sin terminal (sin forma de pedir el email y el «sí») no envía', async () => {
    const net = fakeHttp()
    const r = await allmcps({ cwd: await project(), category: 'legal', send: true, http: net.http })
    expect(r).toMatchObject({ sent: false, ready: false })
    expect(r.steps.find((s) => s.name === 'envío')?.detail).toMatch(/terminal/)
    expect(net.posts()).toHaveLength(0)
  })

  it('error de AllMCPs: lo explica y tapa el email si el servidor lo repite', async () => {
    const net = fakeHttp({ submit: { status: 400, body: { error: 'invalid', message: `Listing already exists for ${EMAIL.toUpperCase()}\n` } } })
    const r = await allmcps({ cwd: await project(), category: 'legal', send: true, askEmail: async () => EMAIL, confirm: async () => true, http: net.http })
    expect(r).toMatchObject({ sent: false, ready: false })
    const detail = r.steps.find((s) => s.name === 'envío')?.detail ?? ''
    expect(detail).toMatch(/AllMCPs respondió 400: Listing already exists for <tu email>/)
    expect(JSON.stringify(r).toLowerCase()).not.toContain(EMAIL)

    const r2 = await allmcps({
      cwd: await project(),
      category: 'legal',
      send: true,
      askEmail: async () => EMAIL,
      confirm: async () => true,
      http: fakeHttp({ submit: { status: 429, body: {} } }).http,
    })
    expect(r2.steps.find((s) => s.name === 'envío')?.detail).toMatch(/demasiadas peticiones/)
  })

  it('avisa si AllMCPs marca la API como obsoleta (cabeceras Deprecation y Sunset)', async () => {
    const net = fakeHttp({
      categories: { status: 200, body: CATEGORIES, deprecation: 'true' },
      submit: { status: 200, body: SUBMIT_OK, deprecation: 'true', sunset: 'Wed, 31 Mar 2027 00:00:00 GMT' },
    })
    const r = await allmcps({ cwd: await project(), category: 'legal', send: true, askEmail: async () => EMAIL, confirm: async () => true, http: net.http })
    expect(r.sent).toBe(true)
    const warns = r.steps.filter((s) => s.name === 'API de AllMCPs')
    expect(warns).toHaveLength(2)
    expect(warns[0]?.status).toBe('warn')
    expect(warns[1]?.detail).toMatch(/se retirará el Wed, 31 Mar 2027/)
  })

  // Formas reales de las respuestas, vistas el 2026-12-17 con GET públicos.
  const CONFLICT: HttpResponse = { status: 409, body: { error: 'conflict', message: 'Listing for "Mi Servidor" already exists' } }
  const SEARCH = '/search?q=Mi%20Servidor&limit=100'
  const none: HttpResponse = { status: 200, body: { total: 0, servers: [] } }
  const pending: HttpResponse = { status: 404, body: { error: 'not_available', message: 'Listing "mi-servidor" is not currently listed in the directory (pending).' } }
  const markdown = (title: string, repo: string): HttpResponse => ({
    status: 200, body: undefined, text: `# ${title}\n\n**Category:** ⚖️ Legal  \n**Repository:** ${repo}  \n**GitHub Stars:** 0  \n`,
  })
  const send = async (http: AllmcpsHttp) =>
    allmcps({ cwd: await project(), category: 'legal', send: true, askEmail: async () => EMAIL, confirm: async () => true, http })

  it('409: dice que ya existe, no envía otra y explica la ficha pendiente, solo con GET y sin el email', async () => {
    const net = fakeHttp({
      submit: CONFLICT,
      get: { [SEARCH]: none, '/servers/mi-servidor': pending, '/mcp/mi-servidor/markdown': markdown('Mi Servidor', 'https://github.com/ana/otro') },
    })
    const r = await send(net.http)
    expect(r).toMatchObject({ sent: false, ready: false, attempted: true })
    expect(r.existing).toEqual([{ id: 'mi-servidor', name: 'Mi Servidor', state: 'pending', url: 'https://github.com/ana/otro', claimed: false }])
    const out = formatAllmcpsResult(r)
    expect(out).toContain('AllMCPs ya tiene una ficha con el nombre «Mi Servidor»; no se ha enviado otra')
    expect(out).toMatch(/pendiente de revisión/)
    expect(out).toContain('apunta a https://github.com/ana/otro, no al tuyo (https://github.com/ana/mi-servidor)')
    expect(out).toContain('https://allmcps.com/mcp/mi-servidor/claim')
    // Un solo envío; lo demás, GET sin el email.
    expect(net.posts()).toHaveLength(1)
    expect(JSON.stringify(net.calls.filter((c) => c.method === 'GET'))).not.toContain(EMAIL)
    expect(JSON.stringify(r)).not.toContain(EMAIL)
  })

  it('409: ficha aprobada, del mismo repositorio y ya reclamada', async () => {
    const server = { id: 'mi-servidor-2', name: 'mi servidor', url: 'https://github.com/ana/mi-servidor.git', ownerVerified: true }
    const r = await send(fakeHttp({ submit: CONFLICT, get: { [SEARCH]: { status: 200, body: { servers: [server, { ...server, id: 'otro', name: 'Mi Servidor Pro' }] } } } }).http)
    // Solo la que se llama igual; «Mi Servidor Pro» es otra herramienta.
    expect(r.existing).toEqual([{ id: 'mi-servidor-2', name: 'mi servidor', state: 'active', url: 'https://github.com/ana/mi-servidor', claimed: true }])
    const out = formatAllmcpsResult(r)
    expect(out).toMatch(/aprobada y visible/)
    expect(out).toMatch(/\(el tuyo\)/)
    expect(out).toMatch(/ya tiene dueño verificado/)
    expect(out).not.toMatch(/\/claim/)
  })

  it('409: si no la encuentra o no puede buscar, lo dice y no se inventa una ficha', async () => {
    const missing = await send(fakeHttp({ submit: CONFLICT, get: { [SEARCH]: none } }).http)
    expect(missing.existing).toEqual([])
    expect(formatAllmcpsResult(missing)).toMatch(/no aparece en las consultas públicas/)

    const offline = await send(fakeHttp({ submit: CONFLICT, get: { [SEARCH]: { status: 429, body: {} } } }).http)
    expect(formatAllmcpsResult(offline)).toMatch(/no se ha podido buscar ahora/)

    // El identificador coincide, pero la ficha se llama de otra forma: no es la del conflicto.
    const other = fakeHttp({ get: { [SEARCH]: none, '/servers/mi-servidor': pending, '/mcp/mi-servidor/markdown': markdown('Otra Cosa', 'https://github.com/x/y') } })
    expect(await findListings(other.http, 'Mi Servidor', ['mi-servidor'])).toEqual({ listings: [], complete: true })
  })

  it('409: lee «Verified owner» del título y deduce el identificador del nombre', async () => {
    const net = fakeHttp({ get: { [SEARCH]: none, '/servers/mi-servidor': pending, '/mcp/mi-servidor/markdown': markdown('Mi Servidor [Verified owner]', 'https://github.com/ana/mi-servidor') } })
    expect((await findListings(net.http, 'Mi Servidor', ['mi-servidor'])).listings[0]).toMatchObject({ name: 'Mi Servidor', claimed: true })
    expect(listingSlug('RGPD Asset Check')).toBe('rgpd-asset-check')
    expect(listingSlug(' ¿Qué Año? (v2) ')).toBe('que-ano-v2')
  })
})
