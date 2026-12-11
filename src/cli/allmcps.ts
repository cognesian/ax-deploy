// `ax-deploy allmcps` (SPEC §12.3): alta del servidor en el directorio AllMCPs por su API pública.
//
// Reglas (§12.3 y docs/decisiones.md, paso 3.5):
// - Ensayo por defecto: comprueba los datos y muestra exactamente qué se enviaría, sin enviar nada ni pedir el email.
// - El envío real solo ocurre con `send` y tras un «sí» expreso del constructor, después de ver todo lo que se manda
//   (nombre, URL, descripción, categoría, licencia y email).
// - El email se pide en el momento (`askEmail`) y solo vive en memoria: no se escribe en ningún archivo, no va en el
//   informe que devuelve esta función y se tapa si el servidor lo repite en un mensaje de error.
// - En la red: GET público de las categorías y, solo tras el «sí», un POST a /api/v1/submit. Sin credenciales.
// Documentación verificada el 2026-12-11: https://allmcps.com/docs/api · https://allmcps.com/api/v1/openapi.json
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
    let body: unknown
    try {
      body = await res.json()
    } catch {
      body = undefined
    }
    const deprecation = res.headers.get('deprecation') ?? undefined
    const sunset = res.headers.get('sunset') ?? undefined
    return { status: res.status, body, ...(deprecation ? { deprecation } : {}), ...(sunset ? { sunset } : {}) }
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
    return { ...report, sent: true, steps, result }
  }
  const msg = str(body.message) ?? str(body.error)
  const why =
    res.status === 0
      ? 'sin conexión o sin respuesta: comprueba tu red y vuelve a intentarlo'
      : res.status === 429
        ? 'AllMCPs dice que hay demasiadas peticiones: espera un minuto'
        : `AllMCPs respondió ${res.status}${msg ? `: ${clean(msg, email)}` : ''}`
  add('envío', 'fail', `${why}. No consta el alta`)
  return { ...report, ready: false, steps }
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
