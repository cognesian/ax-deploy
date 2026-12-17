// Vigila si Polar cambia algo de lo que usa nuestro adaptador (src/billing/polar.ts). Los paquetes ya instalados en
// ordenadores ajenos no se pueden actualizar a la fuerza, así que hay que enterarse antes que los compradores
// (docs/SPEC.md §14.5). Lo ejecuta cada semana .github/workflows/polar-watch.yml, que explica qué hacer si falla.
//
//   node scripts/polar-watch.ts             compara con la copia guardada (scripts/polar-watch.snapshot.json)
//   node scripts/polar-watch.ts --update    vuelve a guardar la copia, DESPUÉS de revisar el cambio
//
// Sin dependencias y sin claves: solo lee páginas públicas y pregunta, en el entorno de pruebas, por una licencia
// inventada. Necesita Node 24 (o 22.18 en adelante), que ejecuta TypeScript directamente.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const VALIDATE_PATH = '/v1/customer-portal/license-keys/validate'
export const SANDBOX = 'https://sandbox-api.polar.sh'
/** Especificación de la versión vigente: es la que reciben los paquetes instalados, que no piden ninguna. */
export const CURRENT_SPEC = 'https://api.polar.sh/openapi.json'
/** La de una versión concreta. De aquí sale la siguiente, hasta tres meses antes de que sea la vigente. */
export const specUrl = (version: string) => `https://polar.sh/docs/openapi/${version}.openapi.json`
/** Lo que enviamos y lo que leemos. Un test comprueba que coincide con el adaptador. */
export const SENT = ['key', 'organization_id', 'benefit_id']
export const READ = ['status', 'organization_id', 'benefit_id', 'expires_at']

const SNAPSHOT = new URL('./polar-watch.snapshot.json', import.meta.url)

type Json = null | boolean | number | string | Json[] | { [k: string]: Json }
type Obj = { [k: string]: Json }
export type Snapshot = { [version: string]: Obj }

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const obj = (v: Json | undefined): Obj => (isObj(v) ? v : {})
const list = (v: Json | undefined): Json[] => (Array.isArray(v) ? v : [])
/** Para comparar sin que importe el orden de las claves. */
const stable = (v: Json | undefined): string =>
  JSON.stringify(v ?? null, (_k, x: Json) => (isObj(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x))

/** Textos que no cambian el funcionamiento: se quitan para que una errata corregida no haga saltar la alarma. */
const isDecoration = (key: string) => ['title', 'description', 'examples', 'example'].includes(key) || key.startsWith('x-')

/** La siguiente versión: salen cada tres meses, en enero, abril, julio y octubre. */
export function nextVersion(version: string): string {
  const m = /^(\d{4})-(01|04|07|10)$/.exec(version)
  if (!m) throw new Error(`Polar ha cambiado la forma de nombrar sus versiones: «${version}»`)
  return m[2] === '10' ? `${Number(m[1]) + 1}-01` : `${m[1]}-${String(Number(m[2]) + 3).padStart(2, '0')}`
}

/** Lo que usamos de una especificación de Polar, y nada más. */
export function extract(spec: Json): Obj {
  const root = obj(spec)

  /** Sigue los `$ref` hasta lo que señalan. */
  const deref = (v: Json | undefined): Obj => {
    let o = obj(v)
    for (let i = 0; i < 10 && typeof o.$ref === 'string'; i++) {
      o = obj(o.$ref.replace(/^#\//, '').split('/').reduce<Json | undefined>((at, k) => obj(at)[k], root))
    }
    return o
  }
  // El tope de profundidad es por si un campo pasa a ser un objeto que se contiene a sí mismo.
  const clean = (v: Json | undefined, depth = 0): Json => {
    if (depth > 8) return '…'
    if (Array.isArray(v)) return v.map((x) => clean(x, depth + 1))
    if (!isObj(v)) return v ?? null
    return Object.fromEntries(Object.entries(deref(v)).filter(([k]) => !isDecoration(k)).map(([k, x]) => [k, clean(x, depth + 1)]))
  }
  /** En lo que enviamos, da igual que Polar deje de admitir `null`: nunca lo enviamos. */
  const withoutNull = (v: Json): Json => {
    const options = list(obj(v).anyOf).filter((o) => obj(o).type !== 'null')
    if (options.length === 0) return v
    const { anyOf: _, ...rest } = obj(v)
    return options.length === 1 ? { ...rest, ...obj(options[0]) } : { ...rest, anyOf: options }
  }
  const fields = (schema: Obj, names: string[], f: (v: Json) => Json = (v) => v): Obj =>
    Object.fromEntries(names.map((n) => [n, n in obj(schema.properties) ? f(clean(obj(schema.properties)[n])) : 'NO EXISTE']))
  const jsonSchema = (v: Json | undefined) => deref(obj(obj(deref(v).content)['application/json']).schema)

  const op = obj(obj(obj(root.paths)[VALIDATE_PATH]).post)
  if (Object.keys(op).length === 0) return { endpoint: 'NO EXISTE' }
  const request = jsonSchema(op.requestBody)
  const responses = obj(op.responses)
  const ok = jsonSchema(responses['200'])
  const required = list(ok.required)
  return {
    endpoint: `POST ${VALIDATE_PATH}`,
    deprecated: op.deprecated === true,
    // Si algún día pide una clave, los paquetes instalados no la tienen.
    security: clean(op.security ?? root.security ?? []),
    requiredParameters: list(op.parameters).map(deref).filter((p) => p.required === true).map((p) => `${p.in}: ${p.name}`).sort(),
    request: { required: list(request.required).map(String).sort(), fields: fields(request, SENT, withoutNull) },
    response: { alwaysPresent: READ.filter((n) => required.includes(n)), fields: fields(ok, READ) },
    // El 404 que significa «esta licencia no vale».
    licenseNotFound: fields(jsonSchema(responses['404']), ['error']),
    statusCodes: Object.keys(responses).sort(),
  }
}

/** Diferencias entre lo guardado y lo de hoy, una por línea. */
export function differences(before: Json | undefined, now: Json | undefined, path = ''): string[] {
  if (isObj(before) && isObj(now)) {
    return [...new Set([...Object.keys(before), ...Object.keys(now)])].sort().flatMap((k) => differences(before[k], now[k], path ? `${path}.${k}` : k))
  }
  return stable(before) === stable(now) ? [] : [`${path}: antes ${stable(before)}, ahora ${stable(now)}`]
}

/** Con qué se compara una versión: con su copia o, si es nueva, con la última guardada antes que ella. */
export function baseline(saved: Snapshot, version: string): { version: string; contract: Obj } | undefined {
  const at = Object.keys(saved).filter((v) => v <= version).sort().at(-1)
  return at === undefined ? undefined : { version: at, contract: saved[at]! }
}

export interface WatchOptions {
  fetch?: typeof fetch
  /** Espera entre reintentos. */
  sleep?: (ms: number) => Promise<void>
}
export interface WatchResult {
  /** Polar ha cambiado algo de lo que usamos. */
  changes: string[]
  /** No se ha podido mirar: no dice nada de si algo ha cambiado. */
  unreachable: string[]
  /** Lo que se ha mirado y está bien. */
  ok: string[]
  /** Lo que hay hoy, para guardarlo con `--update`. */
  today: Snapshot
}

const TRIES = 3

export async function watch(saved: Snapshot, opts: WatchOptions = {}): Promise<WatchResult> {
  const doFetch = opts.fetch ?? fetch
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const r: WatchResult = { changes: [], unreachable: [], ok: [], today: {} }

  /** Pide una dirección. Un corte, un 429 o un 5xx se reintenta: son fallos pasajeros, no cambios. */
  async function ask(url: string, init: RequestInit = {}): Promise<{ status: number; body: Json; version: string | null }> {
    for (let i = 1; ; i++) {
      try {
        const res = await doFetch(url, { ...init, signal: AbortSignal.timeout(30_000) })
        if (res.status === 429 || res.status >= 500) throw new Error(`contesta ${res.status}`)
        const text = await res.text()
        let body: Json
        try {
          body = JSON.parse(text) as Json
        } catch {
          body = text.slice(0, 200)
        }
        return { status: res.status, body, version: res.headers.get('polar-version') }
      } catch (e) {
        if (i >= TRIES) throw new Error(`${url}: ${e instanceof Error ? e.message : String(e)}`)
        await sleep(i * 10_000)
      }
    }
  }

  async function check(label: string, url: string, expected?: string): Promise<string | undefined> {
    const { status, body } = await ask(url)
    const version = obj(obj(body).info).version
    if (status !== 200 || typeof version !== 'string') throw new Error(`${url}: contesta ${status} y no es una especificación`)
    if (expected !== undefined && version !== expected) throw new Error(`${url}: dice ser la versión ${version}`)
    const contract = extract(body)
    r.today[version] = contract
    const base = baseline(saved, version)
    if (!base) {
      r.changes.push(`Versión ${label} (${version}): no hay ninguna copia guardada con la que comparar`)
      return version
    }
    const found = differences(base.contract, contract)
    const compared = base.version === version ? 'su copia' : `la copia de la ${base.version}`
    if (found.length === 0) r.ok.push(`Versión ${label} (${version}): igual que ${compared}`)
    else r.changes.push(...found.map((d) => `Versión ${label} (${version}), comparada con ${compared}: ${d}`))
    return version
  }

  /** La misma pregunta que hace un paquete instalado, con una licencia inventada. Tiene que contestar «no vale». */
  async function probe(label: string, version?: string): Promise<void> {
    const { status, body, version: answered } = await ask(`${SANDBOX}${VALIDATE_PATH}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', ...(version ? { 'Polar-Version': version } : {}) },
      body: JSON.stringify({
        key: 'AX-DEPLOY-POLAR-WATCH',
        organization_id: '00000000-0000-4000-8000-000000000000',
        benefit_id: '00000000-0000-4000-8000-000000000001',
      }),
    })
    const what = `Licencia inventada, ${label}`
    if (status === 404 && obj(body).error === 'ResourceNotFound') r.ok.push(`${what}: «no vale», como siempre (versión ${answered ?? 'sin indicar'})`)
    else r.changes.push(`${what}: antes 404 con "error": "ResourceNotFound", ahora ${status} con ${stable(body).slice(0, 300)}`)
  }

  const attempt = async <T>(f: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await f()
    } catch (e) {
      r.unreachable.push(e instanceof Error ? e.message : String(e))
      return undefined
    }
  }

  const current = await attempt(() => check('vigente', CURRENT_SPEC))
  await attempt(() => probe('sin pedir versión, como los paquetes instalados'))
  if (current !== undefined) {
    const next = await attempt(async () => nextVersion(current))
    if (next !== undefined) {
      await attempt(() => check('siguiente', specUrl(next), next))
      await attempt(() => probe(`pidiendo la versión siguiente (${next})`, next))
    }
  }
  return r
}

export function report(r: WatchResult): string {
  const block = (title: string, lines: string[]) => (lines.length ? [`## ${title}`, '', ...lines.map((l) => `- ${l}`), ''] : [])
  return [
    ...block('Polar ha cambiado algo de lo que usamos', r.changes),
    ...block('No se ha podido mirar', r.unreachable),
    ...block('Sin cambios', r.ok),
    ...(r.changes.length || r.unreachable.length ? ['Qué hacer: está explicado al principio de `.github/workflows/polar-watch.yml`.', ''] : []),
  ].join('\n')
}

async function main(): Promise<void> {
  const update = process.argv.includes('--update')
  const r = await watch(JSON.parse(readFileSync(SNAPSHOT, 'utf8')) as Snapshot)
  const text = report(r)
  console.log(text)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text)
  if (update && r.unreachable.length === 0) {
    writeFileSync(SNAPSHOT, `${JSON.stringify(r.today, null, 2)}\n`)
    console.log('Copia guardada. Revisa las diferencias antes de subirla: git diff scripts/polar-watch.snapshot.json')
  } else if (r.changes.length || r.unreachable.length) {
    if (update) console.log('No se ha guardado la copia: falta información.')
    process.exitCode = 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
