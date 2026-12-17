// `ax-deploy allmcps` (SPEC §12.3): alta del servidor en el directorio AllMCPs por su API pública.
//
// Reglas (§12.3 y docs/decisiones.md, paso 3.5):
// - Ensayo por defecto: comprueba los datos y muestra exactamente qué se enviaría, sin enviar nada ni pedir el email.
// - El envío real solo ocurre con `send` y tras un «sí» expreso del constructor, después de ver todo lo que se manda
//   (nombre, URL, descripción, categoría, licencia y email).
// - El email se pide en el momento (`askEmail`) y solo vive en memoria: no se escribe en ningún archivo, no va en el
//   informe que devuelve esta función y se tapa si el servidor lo repite en un mensaje de error.
// - En la red: GET público de las categorías y, solo tras el «sí», un POST a /api/v1/submit. Sin credenciales.
// - Si AllMCPs contesta 409 (ya hay una ficha con ese nombre), no se reenvía nada: se busca esa ficha con GET públicos,
//   sin el email, y se explica su estado y cómo reclamarla (§14.4).
// Documentación verificada el 2026-12-11 (búsqueda de fichas, el 2026-12-17): https://allmcps.com/docs/api · https://allmcps.com/api/v1/openapi.json
import { resolve } from 'node:path'
import { loadConfig } from '../core/config.js'
import { parseGithubRepo, projectSubdir } from '../core/repo-files.js'
import { repoScopeCheck } from '../generate/altas.js'

export const ALLMCPS_API = 'https://allmcps.com/api/v1'
export const ALLMCPS_SUBMIT_URL = `${ALLMCPS_API}/submit`
export const ALLMCPS_CATEGORIES_URL = `${ALLMCPS_API}/categories`
export const ALLMCPS_TERMS = 'https://allmcps.com/terms#prohibited-conduct'
/** Longitud de la descripción que AllMCPs recomienda en su formulario («reads best on cards»); no es obligatoria. */
export const ALLMCPS_DESC = { min: 40, max: 220 } as const

/** Categoría de AllMCPs tal como la devuelve `GET /api/v1/categories`. */
export interface AllmcpsCategory {
  /** Nombre completo guardado, con emoji (p. ej. «⚖️ Legal»): es el valor que se envía. */
  name: string
  label: string
  slug: string
  group?: string
}

export interface HttpRequest {
  method: 'GET' | 'POST'
  url: string
  /** Cuerpo JSON (solo POST). */
  body?: unknown
}

export interface HttpResponse {
  /** 0 = sin respuesta (red caída o tiempo agotado). */
  status: number
  body: unknown
  /** Texto de la respuesta cuando no es JSON (la versión Markdown de una ficha). */
  text?: string
  /** Cabeceras de retirada de la API (RFC 8594), si las hay. */
  deprecation?: string
  sunset?: string
}

/** Acceso a la red. Se sustituye en los tests: así nunca se envía nada real a AllMCPs. */
export type AllmcpsHttp = (req: HttpRequest) => Promise<HttpResponse>

export const defaultHttp: AllmcpsHttp = async (req) => {
  try {
    const res = await fetch(req.url, {
      method: req.method,
      headers: {
        Accept: 'application/json',
        // Genérico, sin datos del constructor.
        'User-Agent': 'ax-deploy',
        ...(req.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(req.body !== undefined ? { body: JSON.stringify(req.body) } : {}),
      signal: AbortSignal.timeout(15_000),
      redirect: 'error',
    })
    const raw = await res.text().catch(() => '')
    let body: unknown
    let text: string | undefined
    try {
      body = JSON.parse(raw)
    } catch {
      text = raw
    }
    const deprecation = res.headers.get('deprecation') ?? undefined
    const sunset = res.headers.get('sunset') ?? undefined
    return { status: res.status, body, ...(text ? { text } : {}), ...(deprecation ? { deprecation } : {}), ...(sunset ? { sunset } : {}) }
  } catch {
    return { status: 0, body: undefined }
  }
}

export type AllmcpsStepStatus = 'ok' | 'warn' | 'fail'
export interface AllmcpsStep {
  name: string
  status: AllmcpsStepStatus
  detail: string
}

/** Lo que se envía, sin el email (el email nunca sale de `allmcps()`). */
export interface AllmcpsPayload {
  name: string
  url: string
  description: string
  category: string
  license?: string
}

export interface AllmcpsResult {
  id?: string
  status?: string
  claimUrl?: string
  badgeMarkdown?: string
  emailConfirmationRequired?: boolean
}

/** Ficha que ya existe en AllMCPs con el nombre del servidor (tras un 409). */
export interface AllmcpsListing {
  id: string
  name: string
  /** `active` (visible), `pending` (en revisión) u otro estado que diga AllMCPs. */
  state: string
  /** Repositorio o web a la que apunta la ficha. */
  url?: string
  /** true si alguien ya demostró que la ficha es suya. */
  claimed: boolean
}

export interface AllmcpsOptions {
  cwd: string
  /** Categoría elegida: slug (`legal`), etiqueta (`Legal`) o nombre completo (`⚖️ Legal`). */
  category?: string
  /** Si falta la categoría: deja elegirla de la lista (solo en la terminal). */
  chooseCategory?: (categories: AllmcpsCategory[]) => Promise<string | undefined>
  /** true: envío real (pide el email y el «sí»). Por defecto, ensayo. */
  send?: boolean
  /** Pide el email en el momento; recibe el resumen del ensayo para mostrarlo antes. Solo se llama con `send`. */
  askEmail?: (summary: string) => Promise<string | undefined>
  /** Muestra exactamente lo que se envía (email incluido) y pide el «sí». Solo se llama con `send`. */
  confirm?: (summary: string) => Promise<boolean>
  http?: AllmcpsHttp
}

export interface AllmcpsReport {
  /** true si AllMCPs aceptó el alta. */
  sent: boolean
  /** true si todo está listo para enviar. */
  ready: boolean
  steps: AllmcpsStep[]
  /** Lo que se envía, sin el email. */
  payload?: Partial<AllmcpsPayload>
  /** Resumen del ensayo (sin el email). */
  summary: string
  /** Categorías de AllMCPs (para mostrarlas si falta o no vale la elegida). */
  categories: AllmcpsCategory[]
  result?: AllmcpsResult
  /** true si el alta llegó a salir hacia AllMCPs, aunque la rechazara. */
  attempted?: boolean
  /** Solo tras un 409: las fichas que ya existen con ese nombre (vacía si no se encontró ninguna). */
  existing?: AllmcpsListing[]
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined)

/** Comprobación sencilla del formato del email (AllMCPs valida el resto). */
export const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/

/** Lee la lista de `GET /api/v1/categories`; ignora entradas sin `name` o sin `slug`. */
export function parseCategories(body: unknown): AllmcpsCategory[] {
  if (!isObj(body) || !Array.isArray(body.categories)) return []
  return body.categories.flatMap((c): AllmcpsCategory[] => {
    if (!isObj(c)) return []
    const name = str(c.name)
    const slug = str(c.slug)
    if (!name || !slug) return []
    const group = str(c.group)
    return [{ name, slug, label: str(c.label) ?? name, ...(group ? { group } : {}) }]
  })
}

/** Busca la categoría por slug, etiqueta o nombre completo, sin distinguir mayúsculas (como hace AllMCPs al buscar). */
export function findCategory(categories: AllmcpsCategory[], wanted: string): AllmcpsCategory | undefined {
  const w = wanted.trim().toLowerCase()
  return categories.find((c) => [c.slug, c.label, c.name].some((v) => v.toLowerCase() === w))
}

/** Texto del servidor apto para la terminal: una línea, sin caracteres de control, corto y sin el email. */
function clean(text: string, email?: string): string {
  let t = text.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()
  if (email) t = t.replace(new RegExp(email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '<tu email>')
  return t.length > 300 ? `${t.slice(0, 300)}…` : t
}

function deprecationSteps(res: HttpResponse, what: string): AllmcpsStep[] {
  if (!res.deprecation && !res.sunset) return []
  const when = res.sunset ? ` y se retirará el ${clean(res.sunset)}` : ''
  return [{ name: 'API de AllMCPs', status: 'warn', detail: `AllMCPs marca ${what} como obsoleta (cabecera Deprecation)${when}: revisa https://allmcps.com/docs/api y avisa en el repositorio de AX-Deploy` }]
}

/** Identificador que AllMCPs suele dar a un nombre: «RGPD Asset Check» → `rgpd-asset-check`. */
export function listingSlug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
/** Dirección sin `.git` ni barra final, para comparar y enseñar. */
const tidyUrl = (url: string) => parseGithubRepo(url)?.url ?? clean(url)

/**
 * Busca, solo con GET públicos, las fichas que ya usan ese nombre. La búsqueda de AllMCPs solo enseña las aprobadas; para
 * las pendientes se prueba el identificador que saldría del nombre. Solo se acepta una ficha con el mismo nombre.
 * `complete: false` si alguna consulta falló: entonces no se puede asegurar que no haya más.
 */
export async function findListings(http: AllmcpsHttp, name: string, slugs: readonly string[]): Promise<{ listings: AllmcpsListing[]; complete: boolean }> {
  const found = new Map<string, AllmcpsListing>()
  let complete = true
  const get = async (path: string) => {
    const r = await http({ method: 'GET', url: `${ALLMCPS_API}${path}` })
    if (r.status !== 200 && r.status !== 404) complete = false
    return r
  }
  const add = (v: unknown, state: string) => {
    const id = isObj(v) ? str(v.id) : undefined
    const title = isObj(v) ? str(v.name) : undefined
    if (!isObj(v) || !id || !title || !/^[\w.-]+$/.test(id) || !sameText(title, name)) return
    const url = str(v.url)
    found.set(id, { id, name: clean(title), state: clean(str(v.status) ?? state), ...(url ? { url: tidyUrl(url) } : {}), claimed: v.ownerVerified === true })
  }

  const search = await get(`/search?q=${encodeURIComponent(name)}&limit=100`)
  if (isObj(search.body) && Array.isArray(search.body.servers)) for (const s of search.body.servers) add(s, 'active')

  for (const id of new Set(slugs.filter(Boolean))) {
    if (found.has(id)) continue
    const r = await get(`/servers/${encodeURIComponent(id)}`)
    if (r.status === 200 && isObj(r.body)) add(r.body.server, 'active')
    // Pendiente, rechazada o marcada: 404 con el estado entre paréntesis. Los datos salen en su versión de texto.
    if (r.status !== 404 || !isObj(r.body) || r.body.error !== 'not_available') continue
    const state = /\(([a-z_ -]+)\)\.?\s*$/i.exec(str(r.body.message) ?? '')?.[1] ?? 'unknown'
    const page = await get(`/mcp/${encodeURIComponent(id)}/markdown`)
    if (page.status !== 200 || !page.text) continue
    const title = /^# (.+)$/m.exec(page.text)?.[1] ?? ''
    const url = /^\*\*Repository:\*\*\s+(\S+)/m.exec(page.text)?.[1]
    add({ id, name: title.replace(/(\s*\[[^\]]*\])+\s*$/, ''), url, ownerVerified: /\[Verified owner\]/i.test(title) }, state)
  }
  return { listings: [...found.values()], complete }
}

const STATE_TEXT: Record<string, string> = {
  active: 'aprobada y visible en AllMCPs',
  pending: 'pendiente de revisión: existe, pero todavía no sale en las búsquedas',
  rejected: 'rechazada por AllMCPs',
  flagged: 'marcada por AllMCPs para revisarla',
}

/** Explicación de una ficha existente: estado, a dónde apunta y cómo reclamarla. */
function listingSteps(l: AllmcpsListing, ownUrl: string): AllmcpsStep[] {
  const page = `https://allmcps.com/mcp/${l.id}`
  const same = l.url !== undefined && sameText(l.url, ownUrl)
  const steps: AllmcpsStep[] = [
    { name: 'ficha', status: 'ok', detail: `«${l.name}» → ${page}` },
    { name: 'estado', status: l.state === 'active' || l.state === 'pending' ? 'ok' : 'warn', detail: STATE_TEXT[l.state] ?? `AllMCPs dice «${l.state}»` },
    !l.url
      ? { name: 'repositorio', status: 'warn', detail: 'no se ve a cuál apunta: míralo en la ficha' }
      : same
        ? { name: 'repositorio', status: 'ok', detail: `${l.url} (el tuyo)` }
        : { name: 'repositorio', status: 'warn', detail: `apunta a ${l.url}, no al tuyo (${ownUrl}). Si no es tuyo, puede ser la herramienta de otra persona: cambia "title" en ax.config.json para usar otro nombre` },
  ]
  steps.push(
    l.claimed
      ? { name: 'reclamarla', status: 'ok', detail: 'ya tiene dueño verificado. Si eres tú, no hay nada que hacer; si no, escribe a AllMCPs' }
      : { name: 'reclamarla', status: 'warn', detail: `si es tu herramienta, hazlo con tu sesión de AllMCPs: ${page}/claim` },
  )
  return steps
}

const MARK = { ok: '✔', warn: '⚠', fail: '✖' } as const

function payloadLines(p: Partial<AllmcpsPayload>, email: string): string[] {
  return [
    `  name:        ${p.name ?? '(falta)'}`,
    `  url:         ${p.url ?? '(falta)'}`,
    `  description: ${p.description ?? '(falta)'}`,
    `  category:    ${p.category ?? '(falta)'}`,
    ...(p.license ? [`  license:     ${p.license}`] : []),
    `  email:       ${email}`,
  ]
}

/** `ax-deploy allmcps`. Devuelve el informe; no lanza por comprobaciones fallidas (salen en `steps`). */
export async function allmcps(opts: AllmcpsOptions): Promise<AllmcpsReport> {
  const cwd = resolve(opts.cwd)
  const http = opts.http ?? defaultHttp
  const config = await loadConfig(cwd)
  const steps: AllmcpsStep[] = []
  const add = (name: string, status: AllmcpsStepStatus, detail: string) => steps.push({ name, status, detail })
  const payload: Partial<AllmcpsPayload> = { name: config.title ?? config.name, description: config.description }
  if (config.license) payload.license = config.license

  // 1. URL: la raíz del repositorio público de GitHub (AllMCPs pide «GitHub repository or website URL»).
  const repo = parseGithubRepo(config.repository)
  if (repo) {
    payload.url = repo.url
    add('url', 'ok', `${repo.url} (que sea público lo comprueba "ax-deploy doctor")`)
  } else if (config.repository) {
    add('url', 'fail', `"repository" (${config.repository}) no es la raíz de un repositorio: usa https://github.com/<usuario>/<repo>`)
  } else {
    add('url', 'fail', 'falta "repository" en ax.config.json: añade la URL https://github.com/<usuario>/<repo>')
  }
  const sub = projectSubdir(cwd)
  if (sub) {
    const k = repoScopeCheck(sub, 'AllMCPs')
    add(k.name, 'warn', k.detail)
  }

  // 2. Descripción: obligatoria; AllMCPs recomienda 40–220 caracteres.
  const len = config.description.length
  if (len >= ALLMCPS_DESC.min && len <= ALLMCPS_DESC.max) add('descripción', 'ok', `${len} caracteres (AllMCPs recomienda ${ALLMCPS_DESC.min}–${ALLMCPS_DESC.max})`)
  else add('descripción', 'warn', `${len} caracteres; AllMCPs recomienda ${ALLMCPS_DESC.min}–${ALLMCPS_DESC.max} para que se lea bien en su listado: ajusta "description" en ax.config.json (máximo 100 por el registro)`)

  // 3. Categoría: de la lista pública de AllMCPs (GET sin credenciales). Se envía el nombre completo, con emoji.
  const catRes = await http({ method: 'GET', url: ALLMCPS_CATEGORIES_URL })
  const categories = catRes.status >= 200 && catRes.status < 300 ? parseCategories(catRes.body) : []
  steps.push(...deprecationSteps(catRes, 'la lista de categorías'))
  if (categories.length === 0) {
    const why = catRes.status === 0 ? 'sin conexión' : catRes.status === 429 ? 'demasiadas consultas; espera un minuto' : `respuesta ${catRes.status}`
    add('categoría', 'fail', `no se pudo leer la lista de categorías de AllMCPs (${why})`)
  } else {
    let wanted = opts.category
    if (!wanted && opts.chooseCategory) wanted = await opts.chooseCategory(categories)
    if (!wanted) {
      add('categoría', 'fail', `elige una con --category <slug> (p. ej. --category ${categories[0]?.slug}); la lista está abajo`)
    } else {
      const cat = findCategory(categories, wanted)
      if (cat) {
        payload.category = cat.name
        add('categoría', 'ok', `${cat.name} (${cat.slug})`)
      } else {
        add('categoría', 'fail', `"${clean(wanted)}" no es una categoría de AllMCPs: usa uno de los slugs de la lista de abajo`)
      }
    }
  }

  const ready = steps.every((s) => s.status !== 'fail')
  const summary = [
    `Alta en AllMCPs: POST ${ALLMCPS_SUBMIT_URL}`,
    ...steps.map((s) => `${MARK[s.status]} ${s.name}: ${s.detail}`),
    ready ? 'Se enviaría exactamente esto (JSON):' : 'No se puede enviar todavía. Se enviaría esto (JSON):',
    ...payloadLines(payload, '(se te pedirá al enviar; no se guarda en ningún archivo)'),
    `AllMCPs lo deja «pending» y te devuelve un enlace para reclamar la ficha. Una sola alta por servidor (${ALLMCPS_TERMS}).`,
  ].join('\n')

  const report: AllmcpsReport = { sent: false, ready, steps, payload, summary, categories }
  if (!opts.send || !ready) return report

  // Envío real: email en el momento, resumen con todo lo que se manda y «sí» expreso.
  if (!opts.askEmail || !opts.confirm) {
    add('envío', 'fail', 'el envío necesita una terminal para pedirte el email y tu «sí»')
    return { ...report, ready: false }
  }
  const email = (await opts.askEmail(summary))?.trim()
  if (!email) {
    add('envío', 'fail', 'sin email no se envía nada')
    return report
  }
  if (!EMAIL_RE.test(email)) {
    add('email', 'fail', 'el email no tiene un formato válido; no se ha enviado nada')
    return { ...report, ready: false }
  }
  const full = payload as AllmcpsPayload
  const confirmText = [
    `Se va a enviar a ${ALLMCPS_SUBMIT_URL} exactamente esto (JSON):`,
    ...payloadLines(full, email),
    'AllMCPs usará el email para verificar la ficha y avisarte de su estado. AX-Deploy no lo guarda.',
  ].join('\n')
  if (!(await opts.confirm(confirmText))) {
    add('envío', 'warn', 'no confirmado: no se ha enviado nada')
    return report
  }

  const res = await http({ method: 'POST', url: ALLMCPS_SUBMIT_URL, body: { ...full, email } })
  steps.push(...deprecationSteps(res, 'la API de alta'))
  const body = isObj(res.body) ? res.body : {}
  if (res.status >= 200 && res.status < 300 && body.success !== false) {
    const result: AllmcpsResult = {}
    const id = str(body.id)
    const status = str(body.status)
    const claimUrl = str(body.claim_url)
    const badge = str(body.badge_markdown)
    if (id) result.id = clean(id)
    if (status) result.status = clean(status)
    if (claimUrl && /^https:\/\//.test(claimUrl)) result.claimUrl = clean(claimUrl)
    if (badge) result.badgeMarkdown = clean(badge)
    if (typeof body.email_confirmation_required === 'boolean') result.emailConfirmationRequired = body.email_confirmation_required
    add('envío', 'ok', `AllMCPs ha recibido el alta${result.id ? ` (ficha ${result.id})` : ''}, estado «${result.status ?? 'pending'}»`)
    return { ...report, sent: true, attempted: true, steps, result }
  }
  if (res.status === 409) {
    add('envío', 'fail', `AllMCPs ya tiene una ficha con el nombre «${full.name}»; no se ha enviado otra`)
    const { listings, complete } = await findListings(http, full.name, [listingSlug(full.name), listingSlug(config.name)])
    for (const l of listings) steps.push(...listingSteps(l, full.url))
    if (listings.length === 0) {
      add(
        'ficha',
        'warn',
        complete
          ? 'no aparece en las consultas públicas de AllMCPs (puede estar en revisión con otro identificador): búscala en https://allmcps.com con tu sesión'
          : 'no se ha podido buscar ahora (AllMCPs no contesta o pide esperar): búscala en https://allmcps.com',
      )
    }
    return { ...report, ready: false, attempted: true, steps, existing: listings }
  }
  const msg = str(body.message) ?? str(body.error)
  const why =
    res.status === 0
      ? 'sin conexión o sin respuesta: comprueba tu red y vuelve a intentarlo'
      : res.status === 429
        ? 'AllMCPs dice que hay demasiadas peticiones: espera un minuto'
        : `AllMCPs respondió ${res.status}${msg ? `: ${clean(msg, email)}` : ''}`
  add('envío', 'fail', `${why}. No consta el alta`)
  return { ...report, ready: false, attempted: true, steps }
}

/** Texto del ensayo para la terminal: el resumen y, si falta la categoría o no vale, la lista de categorías. */
export function allmcpsDryRunText(r: AllmcpsReport): string {
  const out = [r.summary]
  if (r.categories.length > 0 && r.steps.some((s) => s.name === 'categoría' && s.status === 'fail')) {
    out.push('Categorías de AllMCPs (usa el slug con --category):')
    for (const c of r.categories) out.push(`  ${c.slug.padEnd(32)} ${c.name}`)
  }
  return out.join('\n')
}

/** Texto final para la terminal tras intentar el envío. */
export function formatAllmcpsResult(r: AllmcpsReport): string {
  const out = r.steps.map((s) => `${MARK[s.status]} ${s.name}: ${s.detail}`)
  const res = r.result
  if (!r.sent || !res) return out.join('\n')
  if (res.claimUrl) out.push(`Reclama tu ficha (al verificarla, AllMCPs la aprueba): ${res.claimUrl}`)
  else out.push('AllMCPs no devolvió el enlace para reclamar la ficha: búscala en https://allmcps.com y usa «Claim».')
  if (res.emailConfirmationRequired) out.push('Te han enviado un email de confirmación: pulsa su enlace para recibir los avisos de la revisión.')
  if (res.badgeMarkdown) out.push(`Insignia opcional para tu README (no demuestra la propiedad): ${res.badgeMarkdown}`)
  return out.join('\n')
}
