// Lo que `doctor` y `publish` comparten sobre el Official MCP Registry: versión de mcp-publisher, tipo de cuenta de
// GitHub, cómo iniciar sesión y los pasos para terminar una publicación que se quedó en npm.
// Solo consultas públicas sin credenciales; nunca se lee, pide ni guarda ninguna clave.
import type { Runner } from './publish.js'

/** Respuesta mínima de una consulta pública. `status` 0 = sin respuesta (red, tiempo agotado). */
export interface PublicResponse {
  status: number
  body: unknown
  /** true si GitHub dice que se ha agotado el límite de consultas sin autenticación. */
  rateLimited?: boolean
}

/** Consulta pública GET, sin credenciales. Se puede sustituir en los tests. */
export type PublicFetch = (url: string, headers: Record<string, string>) => Promise<PublicResponse>

export type Lookup<T> = { kind: 'found'; value: T } | { kind: 'not_found' } | { kind: 'error'; reason: string }

export const GITHUB_API = 'https://api.github.com'
export const GITHUB_HEADERS = {
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2026-03-10',
  // GitHub exige un User-Agent; uno genérico, sin datos del constructor.
  'User-Agent': 'ax-deploy',
}

export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export const defaultFetch: PublicFetch = async (url, headers) => {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000), redirect: 'follow' })
    let body: unknown
    try {
      body = await res.json()
    } catch {
      body = undefined
    }
    const rateLimited = (res.status === 403 || res.status === 429) && res.headers.get('x-ratelimit-remaining') === '0'
    return { status: res.status, body, rateLimited }
  } catch {
    return { status: 0, body: undefined }
  }
}

export const unreachable = (r: PublicResponse) =>
  r.rateLimited
    ? 'GitHub ha agotado el límite de consultas sin sesión (60 por hora): vuelve a probar en un rato'
    : r.status === 0
      ? 'sin respuesta (¿sin conexión?)'
      : `respuesta inesperada (HTTP ${r.status})`

/** Compara versiones x.y.z (ignora sufijos). Negativo si a < b. */
export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split(/[.-]/).slice(0, 3).map((n) => Number.parseInt(n, 10) || 0)
  const pb = b.replace(/^v/, '').split(/[.-]/).slice(0, 3).map((n) => Number.parseInt(n, 10) || 0)
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

// ---------- mcp-publisher ----------

/** Primera versión de mcp-publisher con `wait-for-npm` (2026-12-13; la 1.8.28 no lo trae). */
export const MIN_WAIT_FOR_NPM = '1.8.29'

export interface PublisherInfo {
  installed: boolean
  version?: string
}

export async function publisherInfo(run: Runner, cwd: string): Promise<PublisherInfo> {
  const r = await run('mcp-publisher', ['--version'], { cwd })
  if (r.code === 127) return { installed: false }
  const version = /(\d+\.\d+\.\d+)/.exec(r.stdout + '\n' + r.stderr)?.[1]
  return { installed: true, ...(version ? { version } : {}) }
}

// ---------- Cuenta de GitHub del espacio de nombres ----------

/** Dueño del espacio de nombres: `io.github.<dueño>/<servidor>`. */
export const namespaceOwner = (mcpName: string) => mcpName.slice('io.github.'.length).split('/')[0] ?? ''

/** Tipo de la cuenta de GitHub: `User` u `Organization`. */
export async function githubAccountType(owner: string, get: PublicFetch): Promise<Lookup<string>> {
  const r = await get(`${GITHUB_API}/users/${encodeURIComponent(owner)}`, GITHUB_HEADERS)
  if (r.status === 404) return { kind: 'not_found' }
  if (r.status !== 200 || !isObj(r.body) || typeof r.body.type !== 'string') return { kind: 'error', reason: unreachable(r) }
  return { kind: 'found', value: r.body.type }
}

export const personalLoginNote = (owner: string) => `inicia sesión con "mcp-publisher login github" como ${owner}`

// Sin `--token`: la clave quedaría escrita en el historial de la terminal.
export const orgLoginNote = (owner: string) =>
  `"${owner}" es una organización: el registro exige que seas Owner (ser miembro no basta) y "mcp-publisher login github" interactivo no sirve. Usa un token clásico con solo "read:org" en MCP_GITHUB_TOKEN, justo antes de publicar`

/** Pide la clave sin mostrarla, inicia sesión y la borra. En una línea: si se pega entera, `read` no se come el resto. */
const ORG_LOGIN_COMMAND = 'read -rs MCP_GITHUB_TOKEN && export MCP_GITHUB_TOKEN && mcp-publisher login github; unset MCP_GITHUB_TOKEN'

/** Línea con un comando para copiar. */
const cmd = (c: string) => `       ${c}`

/**
 * Cómo iniciar sesión en el registro según el tipo de cuenta; si no se sabe, las dos vías. La primera línea continúa la
 * frase de quien la llama. `before`: el paso para el que hace falta la sesión.
 */
export function loginLines(owner: string, account: Lookup<string>, before: string): string[] {
  const when = `La sesión dura 5 minutos: hazlo justo antes ${before}.`
  const personal = [`${personalLoginNote(owner)}:`, cmd('mcp-publisher login github')]
  const org = [
    `${orgLoginNote(owner)}.`,
    '     En macOS o Linux, ejecuta esta línea, pega la clave y pulsa Intro. No se verá ni quedará en el historial; no la escribas en un chat:',
    cmd(ORG_LOGIN_COMMAND),
  ]
  const type = account.kind === 'found' ? account.value : undefined
  if (type === 'User') return [when, `     Cuenta personal: ${personal[0]}`, ...personal.slice(1)]
  if (type === 'Organization') return [when, `     ${org[0]}`, ...org.slice(1)]
  return [
    `${when} No se pudo saber si "${owner}" es una cuenta personal o una organización: usa la que corresponda.`,
    `     a) Si es tu cuenta personal, ${personal[0]}`,
    ...personal.slice(1),
    `     b) Si ${org[0]}`,
    ...org.slice(1),
  ]
}

// ---------- Terminar una publicación a medias ----------

const shellQuote = (s: string) => `'${s.replaceAll("'", "'\\''")}'`

export interface FinishInput {
  outDir: string
  owner: string
  account: Lookup<string>
  publisher: PublisherInfo
}

/** Pasos para publicar en el registro un paquete que ya está en npm. */
export function finishSteps(f: FinishInput): string {
  const steps: string[][] = [['Entra en la carpeta de salida:', cmd(`cd ${shellQuote(f.outDir)}`)]]

  const { installed, version } = f.publisher
  if (!installed) {
    steps.push(['Instala mcp-publisher:', cmd('brew install mcp-publisher')])
  } else if (!version) {
    steps.push([
      `Comprueba que mcp-publisher es la ${MIN_WAIT_FOR_NPM} o posterior (no se pudo leer su versión). Si es anterior, actualízalo:`,
      cmd('mcp-publisher --version'),
      cmd('brew upgrade mcp-publisher'),
    ])
  } else if (compareVersions(version, MIN_WAIT_FOR_NPM) < 0) {
    steps.push([
      `Actualiza mcp-publisher: tienes la ${version} y el paso siguiente necesita la ${MIN_WAIT_FOR_NPM} o posterior:`,
      cmd('brew upgrade mcp-publisher'),
    ])
  }

  steps.push([
    'Espera a que npm muestre el paquete (unos 5 minutos; a veces, 15 o más). Si se agota el tiempo, repite este paso:',
    cmd('mcp-publisher wait-for-npm --timeout 20m server.json'),
  ])

  const [when, ...login] = loginLines(f.owner, f.account, 'del último paso')
  steps.push([`Inicia sesión en el registro. ${when}`, ...login])

  steps.push(['Publica en el registro:', cmd('mcp-publisher publish server.json')])
  return steps.map(([title, ...rest], i) => [`  ${i + 1}. ${title}`, ...rest].join('\n')).join('\n')
}
