// `ax-deploy doctor` (SPEC §12.1): comprueba, destino por destino, si el constructor tiene lo necesario para publicar
// y le dice qué le falta y cómo conseguirlo.
//
// Reglas de seguridad (§12.1 y §3.4):
// - No escribe ni cambia nada: solo lee ax.config.json, glama.json, .github/dependabot.yml y el README.md de la raíz (HOL
//   busca en él «MCP server»), mira si existen LICENSE y SECURITY.md y ejecuta los
//   comandos de estado de cada herramienta (`npm whoami`, `mcp-publisher --version`, `gh auth status`), que no
//   muestran claves. De esas salidas solo se toma el nombre de usuario o la versión; nunca se imprimen enteras.
// - Nunca lee secretos: de la sesión de mcp-publisher solo mira si el archivo existe y cuándo se escribió (`stat`),
//   sin abrirlo. No lee .npmrc, .git/config ni variables de entorno.
// - En la red solo hace consultas públicas sin autenticación (GET a la API de GitHub, al registro de npm y al
//   Official MCP Registry), sin enviar ninguna credencial.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { loadConfig, type AxConfig } from '../core/config.js'
import { findGitRoot, projectSubdir, repoFiles } from '../core/repo-files.js'
import { GITHUB_MCP_DISCUSSION, MCP_SO_SUBMIT, holReadmeCheck, repoScopeCheck, sentenceCount, type KitCheck } from '../generate/altas.js'
import { GLAMA_JSON_FILE, GLAMA_SCHEMA, glamaJsonProblem } from '../generate/glama.js'
import { repoKitChecks } from '../generate/repo-kit.js'
import { ALLMCPS_DESC } from './allmcps.js'
import {
  compareVersions, defaultFetch, GITHUB_API, GITHUB_HEADERS, githubAccountType, isObj, namespaceOwner, orgLoginNote, personalLoginNote,
  publisherInfo, unreachable, type Lookup, type PublicFetch,
} from './mcp-registry.js'
import { defaultRunner, PUBLISHER_TOKEN_FILE, type Runner } from './publish.js'

export type CheckStatus = 'ok' | 'warn' | 'fail' | 'manual'

export interface DoctorCheck {
  name: string
  status: CheckStatus
  /** Qué se comprobó o qué falta, con el paso concreto para arreglarlo. */
  detail: string
}

export interface DestinationReport {
  id: string
  name: string
  /** ready: nada falla · warnings: listo, con avisos · missing: falta algo. */
  state: 'ready' | 'warnings' | 'missing'
  checks: DoctorCheck[]
}

export interface DoctorReport {
  destinations: DestinationReport[]
  /** Directorios que leen del Official MCP Registry (no requieren trabajo). */
  covered: { names: string[]; published: boolean }
}

export interface DoctorOptions {
  cwd: string
  runner?: Runner
  fetch?: PublicFetch
  /** Para tests: dónde guarda mcp-publisher su sesión (solo se mira si existe, nunca se lee). */
  publisherTokenFile?: string
  /** Para tests: hora actual. */
  now?: Date
}

/** Las versiones de mcp-publisher anteriores fallan con «invalid audience» (ver docs/destinos.md). */
export const MIN_MCP_PUBLISHER = '1.7.6'
/** El registro MCP caduca la sesión de mcp-publisher a los 5 minutos (docs/decisiones.md, paso 0.7). */
const PUBLISHER_SESSION_MS = 5 * 60 * 1000

const NPM_REGISTRY = 'https://registry.npmjs.org'
const MCP_REGISTRY = 'https://registry.modelcontextprotocol.io/v0.1'
export { compareVersions, findGitRoot }
export type { PublicFetch, PublicResponse } from './mcp-registry.js'

// ---------- Datos que se recogen una sola vez ----------

interface RepoInfo {
  public: boolean
  archived: boolean
  ownerType: string
  /** spdx_id que detecta GitHub (`NOASSERTION` si no la reconoce), o null si no hay licencia. */
  license: string | null
}

interface Facts {
  config: AxConfig
  repo?: { owner: string; name: string; url: string }
  gitRoot?: string
  /** Subcarpeta del repositorio git en la que está el proyecto (`''` = raíz; undefined = fuera de git). */
  subdir?: string
  /** README.md de la raíz y si HOL lo reconoce como servidor MCP. */
  holReadme: KitCheck
  /** SECURITY.md y dependabot.yml: HOL resta puntos si faltan, pero no son obligatorios. */
  repoKit: KitCheck[]
  licenseFile?: string
  readmeFile?: string
  /** glama.json en la raíz del repositorio; `problem` si no cumple el formato de Glama. */
  glamaJson: { exists: boolean; problem?: string }
  githubRepo?: Lookup<RepoInfo>
  /** Tipo de la cuenta de GitHub del espacio de nombres de mcpName (`User` u `Organization`). */
  namespace: { owner: string; type: Lookup<string> }
  npmUser: string | null
  npmPackage: Lookup<{ versions: string[]; latest?: string; maintainers: string[] }>
  publisher: { installed: boolean; version?: string; latest: Lookup<string> }
  publisherSession: { exists: boolean; ageMs?: number }
  registry: Lookup<string>
  /** Solo si la versión de ax.config.json ya está en npm y el paquete no es de otra persona: si está en el registro MCP. */
  registryVersion?: Lookup<true>
  gh: { installed: boolean; user?: string }
}

function parseRepo(url: string | undefined): Facts['repo'] {
  if (!url) return undefined
  const m = /^https:\/\/github\.com\/([^/]+)\/([^/#?]+?)(?:\.git)?\/?$/.exec(url)
  return m?.[1] && m[2] ? { owner: m[1], name: m[2], url } : undefined
}

async function gatherFacts(opts: DoctorOptions): Promise<Facts> {
  const cwd = resolve(opts.cwd)
  const run = opts.runner ?? defaultRunner
  const get = opts.fetch ?? defaultFetch
  const now = (opts.now ?? new Date()).getTime()
  const config = await loadConfig(cwd)
  const repo = parseRepo(config.repository)
  const nsOwner = namespaceOwner(config.mcpName)
  const { gitRoot, licenseFile, readmeFile } = repoFiles(cwd)
  const subdir = projectSubdir(cwd)
  // glama.json no es un secreto: se lee para comprobar que tiene "maintainers".
  const glamaPath = join(gitRoot ?? cwd, GLAMA_JSON_FILE)
  let glamaJson: Facts['glamaJson'] = { exists: false }
  if (existsSync(glamaPath)) {
    let problem: string | undefined
    try {
      problem = glamaJsonProblem(JSON.parse(readFileSync(glamaPath, 'utf8')))
    } catch {
      problem = 'no es JSON válido'
    }
    glamaJson = { exists: true, ...(problem ? { problem } : {}) }
  }

  const githubRepoP: Promise<Lookup<RepoInfo> | undefined> = repo
    ? get(`${GITHUB_API}/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`, GITHUB_HEADERS).then((r) => {
        if (r.status === 404) return { kind: 'not_found' }
        if (r.status !== 200 || !isObj(r.body)) return { kind: 'error', reason: unreachable(r) }
        const b = r.body
        const license = isObj(b.license) && typeof b.license.spdx_id === 'string' ? b.license.spdx_id : null
        const owner = isObj(b.owner) && typeof b.owner.type === 'string' ? b.owner.type : ''
        return { kind: 'found', value: { public: b.private === false, archived: b.archived === true, ownerType: owner, license } }
      })
    : Promise.resolve(undefined)

  const nsTypeP: Promise<Lookup<string>> = githubRepoP.then(async (gr) => {
    // Si el repo es del mismo dueño, su tipo ya lo sabemos: una consulta menos al límite de 60 por hora.
    if (gr?.kind === 'found' && repo && repo.owner.toLowerCase() === nsOwner.toLowerCase() && gr.value.ownerType) {
      return { kind: 'found', value: gr.value.ownerType }
    }
    return githubAccountType(nsOwner, get)
  })

  const npmUserP = run('npm', ['whoami'], { cwd }).then((r) => {
    const u = r.stdout.trim()
    return r.code === 0 && /^[a-z0-9][a-z0-9._-]*$/i.test(u) ? u : null
  })

  const npmName = config.name.startsWith('@') ? config.name.replace('/', '%2f') : encodeURIComponent(config.name)
  const npmPackageP: Promise<Facts['npmPackage']> = get(`${NPM_REGISTRY}/${npmName}`, { Accept: 'application/json' }).then((r) => {
    if (r.status === 404) return { kind: 'not_found' }
    if (r.status !== 200 || !isObj(r.body)) return { kind: 'error', reason: unreachable(r) }
    const versions = isObj(r.body.versions) ? Object.keys(r.body.versions) : []
    const tags = isObj(r.body['dist-tags']) ? r.body['dist-tags'] : {}
    const maintainers = Array.isArray(r.body.maintainers)
      ? r.body.maintainers.flatMap((m) => (isObj(m) && typeof m.name === 'string' ? [m.name] : []))
      : []
    return { kind: 'found', value: { versions, maintainers, ...(typeof tags.latest === 'string' ? { latest: tags.latest } : {}) } }
  })

  const publisherP = publisherInfo(run, cwd)
  const publisherLatestP: Promise<Lookup<string>> = get(
    `${GITHUB_API}/repos/modelcontextprotocol/registry/releases/latest`,
    GITHUB_HEADERS,
  ).then((r) =>
    r.status === 200 && isObj(r.body) && typeof r.body.tag_name === 'string'
      ? { kind: 'found', value: r.body.tag_name.replace(/^v/, '') }
      : { kind: 'error', reason: unreachable(r) },
  )

  const registryP: Promise<Lookup<string>> = get(
    `${MCP_REGISTRY}/servers/${encodeURIComponent(config.mcpName)}/versions/latest`,
    { Accept: 'application/json' },
  ).then((r) => {
    if (r.status === 404) return { kind: 'not_found' }
    const server = isObj(r.body) && isObj(r.body.server) ? r.body.server : undefined
    if (r.status !== 200 || !server || typeof server.version !== 'string') return { kind: 'error', reason: unreachable(r) }
    return { kind: 'found', value: server.version }
  })

  // «latest» no basta: puede haber otra versión más nueva. Las borradas cuentan: su número ya está usado.
  const registryVersionP: Promise<Lookup<true> | undefined> = Promise.all([npmPackageP, registryP, npmUserP]).then(async ([pkg, latest, user]) => {
    if (pkg.kind !== 'found' || !pkg.value.versions.includes(config.version)) return undefined
    if (user && !pkg.value.maintainers.includes(user)) return undefined
    if (latest.kind === 'error') return latest
    if (latest.kind === 'found' && latest.value === config.version) return { kind: 'found', value: true }
    const r = await get(
      `${MCP_REGISTRY}/servers/${encodeURIComponent(config.mcpName)}/versions/${encodeURIComponent(config.version)}?include_deleted=true`,
      { Accept: 'application/json' },
    )
    if (r.status === 404) return { kind: 'not_found' }
    return r.status === 200 ? { kind: 'found', value: true } : { kind: 'error', reason: unreachable(r) }
  })

  // `gh auth status` no muestra el token salvo con --show-token (https://cli.github.com/manual/gh_auth_status).
  // Solo se toma el nombre de la cuenta; la salida no se imprime.
  const ghP = run('gh', ['auth', 'status', '--hostname', 'github.com', '--active'], { cwd }).then((r) => {
    if (r.code === 127) return { installed: false }
    const user = r.code === 0 ? /account\s+([A-Za-z0-9-]+)/.exec(r.stdout + '\n' + r.stderr)?.[1] : undefined
    return { installed: true, ...(user ? { user } : {}) }
  })

  // Sesión de mcp-publisher: solo `stat` (existe y cuándo se escribió). Nunca se abre el archivo.
  const tokenFile = opts.publisherTokenFile ?? PUBLISHER_TOKEN_FILE
  let publisherSession: Facts['publisherSession'] = { exists: false }
  try {
    publisherSession = { exists: true, ageMs: now - statSync(tokenFile).mtimeMs }
  } catch {
    // no existe
  }

  const [githubRepo, nsType, npmUser, npmPackage, publisher, publisherLatest, registry, registryVersion, gh] = await Promise.all([
    githubRepoP, nsTypeP, npmUserP, npmPackageP, publisherP, publisherLatestP, registryP, registryVersionP, ghP,
  ])
  return {
    config,
    ...(repo ? { repo } : {}),
    ...(gitRoot ? { gitRoot } : {}),
    ...(subdir !== undefined ? { subdir } : {}),
    holReadme: holReadmeCheck(cwd),
    repoKit: repoKitChecks(cwd, config),
    ...(licenseFile ? { licenseFile } : {}),
    ...(readmeFile ? { readmeFile } : {}),
    glamaJson,
    ...(githubRepo ? { githubRepo } : {}),
    namespace: { owner: nsOwner, type: nsType },
    npmUser,
    npmPackage,
    publisher: { ...publisher, latest: publisherLatest },
    publisherSession,
    registry,
    ...(registryVersion ? { registryVersion } : {}),
    gh,
  }
}

// ---------- Comprobaciones reutilizables ----------

const check = (name: string, status: CheckStatus, detail: string): DoctorCheck => ({ name, status, detail })

function repoCheck(f: Facts): DoctorCheck {
  const name = 'repositorio público en GitHub'
  if (!f.repo) {
    return check(name, 'fail', 'falta "repository" en ax.config.json: añade la URL https://github.com/<usuario>/<repo>')
  }
  const gr = f.githubRepo
  if (!gr || gr.kind === 'error') return check(name, 'warn', `no se pudo comprobar ${f.repo.url}: ${gr?.kind === 'error' ? gr.reason : ''}`)
  if (gr.kind === 'not_found') {
    return check(name, 'fail', `${f.repo.url} no existe o es privado: créalo o hazlo público en GitHub (Settings → General → Danger Zone → Change visibility) y sube el código`)
  }
  if (gr.value.archived) return check(name, 'warn', `${f.repo.url} es público, pero está archivado (solo lectura)`)
  return check(name, 'ok', `${f.repo.url} es público`)
}

function licenseChecks(f: Facts): DoctorCheck[] {
  const out: DoctorCheck[] = []
  const declared = f.config.license
  out.push(
    declared
      ? check('licencia en package.json', 'ok', `"${declared}" (de "license" en ax.config.json)`)
      : check('licencia en package.json', 'fail', 'añade "license" a ax.config.json con un identificador SPDX, p. ej. "MIT" o "Apache-2.0"'),
  )
  out.push(
    f.licenseFile
      ? check('archivo LICENSE', 'ok', `encontrado: ${f.licenseFile}`)
      : check('archivo LICENSE', 'fail', 'no hay archivo LICENSE en el proyecto ni en la raíz del repositorio: añade el texto oficial de tu licencia y súbelo a GitHub'),
  )
  const gr = f.githubRepo
  if (gr?.kind === 'found') {
    const spdx = gr.value.license
    if (!spdx) {
      out.push(check('licencia reconocida por GitHub', 'fail', 'GitHub no ve ninguna licencia en el repositorio: sube el archivo LICENSE a la raíz del repo'))
    } else if (spdx === 'NOASSERTION') {
      out.push(check('licencia reconocida por GitHub', 'fail', 'GitHub no reconoce la licencia del repositorio: usa el texto oficial sin cambios (p. ej. de https://choosealicense.com)'))
    } else if (declared && spdx.toLowerCase() !== declared.toLowerCase()) {
      out.push(check('licencia reconocida por GitHub', 'warn', `GitHub detecta ${spdx}, pero ax.config.json dice ${declared}: haz que coincidan`))
    } else {
      out.push(check('licencia reconocida por GitHub', 'ok', spdx))
    }
  }
  return out
}

function readmeCheck(f: Facts): DoctorCheck {
  return f.readmeFile
    ? check('README del repositorio', 'ok', `encontrado: ${f.readmeFile}`)
    : check('README del repositorio', 'fail', 'no hay README.md en la raíz del repositorio: escribe uno (qué hace y cómo instalarlo) y súbelo a GitHub')
}

/**
 * Los directorios listan el repositorio entero: si la herramienta está en una subcarpeta (p. ej. junto a otras
 * herramientas), la ficha mostrará el README, la licencia y el código de todo el repositorio. Solo se mira la copia
 * local (sin abrir .git/config); fuera de un repositorio git no se comprueba.
 */
function repoScopeChecks(f: Facts, who: string): DoctorCheck[] {
  if (f.subdir === undefined) return []
  const k = repoScopeCheck(f.subdir, who)
  return [check(k.name, k.ok ? 'ok' : 'warn', k.detail)]
}

function registryPublishedCheck(f: Facts): DoctorCheck {
  const name = 'publicado en el Official MCP Registry'
  if (f.registry.kind === 'found') return check(name, 'ok', `${f.config.mcpName}@${f.registry.value}`)
  if (f.registry.kind === 'not_found') return check(name, 'fail', `${f.config.mcpName} aún no está: publícalo primero con "ax-deploy publish"`)
  return check(name, 'warn', `no se pudo comprobar: ${f.registry.reason}`)
}

// ---------- Destinos ----------

/** Para una versión que está en npm y falta en el registro: `publish` ya explica cómo terminar. */
const finishRegistry = (f: Facts) =>
  // Sin sesión de npm no se sabe de quién es el paquete.
  `${f.npmUser ? '' : 'si el paquete es tuyo, '}no subas la versión, termina el registro. "ax-deploy publish" te muestra los pasos`

function npmDestination(f: Facts): DoctorCheck[] {
  const c: DoctorCheck[] = []
  const spec = `${f.config.name}@${f.config.version}`
  c.push(f.npmUser ? check('sesión de npm', 'ok', `como ${f.npmUser}`) : check('sesión de npm', 'fail', 'no has iniciado sesión: ejecuta "npm login" (justo antes de publicar: la sesión dura poco)'))
  const p = f.npmPackage
  if (p.kind === 'not_found') {
    c.push(check('nombre en npm', 'ok', `${f.config.name} está libre: se creará al publicar`))
  } else if (p.kind === 'error') {
    c.push(check('nombre en npm', 'warn', `no se pudo consultar npm: ${p.reason}`))
  } else {
    const latest = p.value.latest ? ` (última: ${p.value.latest})` : ''
    if (f.npmUser && !p.value.maintainers.includes(f.npmUser)) {
      c.push(check('nombre en npm', 'fail', `${f.config.name} ya existe y ${f.npmUser} no está entre quienes pueden publicarlo (${p.value.maintainers.join(', ') || 'desconocido'}): cambia "name" en ax.config.json o pide acceso`))
    } else if (f.npmUser) {
      c.push(check('nombre en npm', 'ok', `${f.config.name} es tuyo${latest}`))
    } else {
      c.push(check('nombre en npm', 'warn', `${f.config.name} ya existe${latest}: inicia sesión para comprobar que es tuyo`))
    }
    const inRegistry = f.registryVersion
    if (!p.value.versions.includes(f.config.version)) {
      c.push(check('versión', 'ok', `${spec} está libre`))
    } else if (inRegistry?.kind === 'not_found') {
      c.push(check('versión', 'warn', `${spec} ya está en npm, pero falta en el registro MCP: ${finishRegistry(f)}`))
    } else if (inRegistry?.kind === 'error') {
      c.push(check('versión', 'warn', `${spec} ya está en npm. No se pudo consultar si también está en el registro MCP: ${inRegistry.reason}. Compruébalo antes de subir la versión`))
    } else {
      c.push(check('versión', 'warn', `${spec} ya está publicada: sube "version" en ax.config.json para publicar otra`))
    }
  }
  c.push(
    f.config.license
      ? check('licencia en package.json', 'ok', f.config.license)
      : check('licencia en package.json', 'warn', 'sin "license" en ax.config.json: npm lo publicará sin licencia'),
  )
  return c
}

function officialRegistryDestination(f: Facts): DoctorCheck[] {
  const c: DoctorCheck[] = []
  const pub = f.publisher
  if (!pub.installed) {
    c.push(check('mcp-publisher', 'fail', 'no está instalado: brew install mcp-publisher'))
  } else if (!pub.version) {
    c.push(check('mcp-publisher', 'warn', 'instalado, pero no se pudo leer su versión'))
  } else if (compareVersions(pub.version, MIN_MCP_PUBLISHER) < 0) {
    c.push(check('mcp-publisher', 'fail', `versión ${pub.version}: las anteriores a ${MIN_MCP_PUBLISHER} fallan con «invalid audience». Actualiza: brew upgrade mcp-publisher`))
  } else if (pub.latest.kind === 'found' && compareVersions(pub.version, pub.latest.value) < 0) {
    c.push(check('mcp-publisher', 'warn', `versión ${pub.version}; la última es ${pub.latest.value}: brew upgrade mcp-publisher`))
  } else {
    c.push(check('mcp-publisher', 'ok', `versión ${pub.version}${pub.latest.kind === 'found' ? ' (la última)' : ''}`))
  }

  const ns = f.namespace
  const nsName = `espacio de nombres io.github.${ns.owner}`
  if (ns.type.kind === 'not_found') {
    c.push(check(nsName, 'fail', `no existe la cuenta de GitHub "${ns.owner}": corrige "mcpName" en ax.config.json`))
  } else if (ns.type.kind === 'error') {
    c.push(check(nsName, 'warn', `no se pudo comprobar la cuenta de GitHub: ${ns.type.reason}`))
  } else if (ns.type.value === 'Organization') {
    c.push(
      check(
        nsName,
        'manual',
        orgLoginNote(ns.owner),
      ),
    )
  } else {
    c.push(check(nsName, 'ok', `cuenta personal: ${personalLoginNote(ns.owner)}`))
  }
  if (f.repo && f.repo.owner.toLowerCase() !== ns.owner.toLowerCase()) {
    c.push(check('mcpName y repositorio', 'warn', `mcpName usa "${ns.owner}" y el repositorio es de "${f.repo.owner}": el registro lo admite, pero confunde. Mejor que coincidan`))
  }

  const s = f.publisherSession
  if (s.exists && s.ageMs !== undefined && s.ageMs < PUBLISHER_SESSION_MS) {
    c.push(check('sesión de mcp-publisher', 'ok', 'iniciada hace menos de 5 minutos'))
  } else {
    c.push(
      check(
        'sesión de mcp-publisher',
        'manual',
        `${s.exists ? 'la sesión guardada ya ha caducado' : 'no hay sesión'}: dura 5 minutos, así que inicia sesión justo antes de publicar`,
      ),
    )
  }

  if (f.registryVersion?.kind === 'not_found') {
    const latest = f.registry.kind === 'found' ? ` (allí la última es la ${f.registry.value})` : ''
    c.push(check('estado en el registro', 'warn', `falta la ${f.config.version}${latest}, que ya está en npm: ${finishRegistry(f)}`))
  } else if (f.registryVersion?.kind === 'error' && f.registry.kind !== 'error') {
    const latest = f.registry.kind === 'found' ? `publicada la ${f.registry.value}; ` : ''
    c.push(check('estado en el registro', 'warn', `${latest}no se pudo consultar si está la ${f.config.version}: ${f.registryVersion.reason}`))
  } else if (f.registryVersion?.kind === 'found') {
    c.push(check('estado en el registro', 'warn', `${f.config.mcpName}@${f.config.version} ya está publicada: sube "version" para publicar otra`))
  } else if (f.registry.kind === 'found') {
    const same = f.registry.value === f.config.version
    c.push(
      check(
        'estado en el registro',
        same ? 'warn' : 'ok',
        same
          ? `${f.config.mcpName}@${f.registry.value} ya está publicada: sube "version" para publicar otra`
          : `publicada la ${f.registry.value}; se publicaría la ${f.config.version}`,
      ),
    )
  } else if (f.registry.kind === 'not_found') {
    c.push(check('estado en el registro', 'ok', `${f.config.mcpName} aún no está publicado`))
  } else {
    c.push(check('estado en el registro', 'warn', `no se pudo consultar: ${f.registry.reason}`))
  }
  c.push(check('orden', 'ok', 'el paquete tiene que estar antes en npm: "ax-deploy publish" lo hace en ese orden'))
  return c
}

function glamaDestination(f: Facts): DoctorCheck[] {
  const c = [repoCheck(f), ...repoScopeChecks(f, 'Glama'), ...licenseChecks(f), readmeCheck(f)]
  const orgRepo = f.githubRepo?.kind === 'found' && f.githubRepo.value.ownerType === 'Organization'
  const where = f.gitRoot ? `la raíz del repositorio (${f.gitRoot})` : 'la raíz del repositorio'
  const kit = `${f.config.outDir}/altas/glama.json`
  const howTo = f.config.maintainers
    ? `"ax-deploy build" lo deja en ${kit}: cópialo a ${where} y súbelo a GitHub`
    : `añade "maintainers": ["<tu usuario de GitHub>"] a ax.config.json y ejecuta "ax-deploy build", que lo deja en ${kit}; cópialo a ${where} y súbelo a GitHub`
  if (f.glamaJson.exists && !f.glamaJson.problem) {
    c.push(check('glama.json', 'ok', `encontrado en ${where} (comprueba que esté subido a GitHub)`))
  } else if (f.glamaJson.exists) {
    c.push(check('glama.json', orgRepo ? 'fail' : 'warn', `el glama.json de ${where} no sirve: ${f.glamaJson.problem}. Usa el formato de ${GLAMA_SCHEMA}: ${howTo}`))
  } else if (orgRepo) {
    c.push(check('glama.json', 'fail', `el repositorio es de una organización: Glama exige glama.json con tu usuario en "maintainers": ${howTo}`))
  } else {
    c.push(check('glama.json', 'warn', `recomendado para reclamar la ficha: ${howTo}`))
  }
  c.push(check('cuenta de Glama', 'manual', `necesitas una cuenta de Glama enlazada a GitHub; el alta se hace a mano en https://glama.ai/mcp/servers («Add MCP Server»), con los datos de ${f.config.outDir}/altas/glama.md`))
  return c
}

function allmcpsDestination(f: Facts): DoctorCheck[] {
  const c: DoctorCheck[] = []
  const len = f.config.description.length
  c.push(
    len >= ALLMCPS_DESC.min && len <= ALLMCPS_DESC.max
      ? check('descripción', 'ok', `${len} caracteres (AllMCPs recomienda ${ALLMCPS_DESC.min}–${ALLMCPS_DESC.max})`)
      : check('descripción', 'warn', `${len} caracteres; AllMCPs recomienda ${ALLMCPS_DESC.min}–${ALLMCPS_DESC.max} para que se lea bien en su listado: alarga "description" en ax.config.json (máximo 100 por el registro)`),
  )
  c.push(repoCheck(f), ...repoScopeChecks(f, 'AllMCPs'))
  c.push(check('alta', 'manual', 'ensáyala con "ax-deploy allmcps --category <slug>" y envíala con --send: te pide el email en el momento y tu «sí»; AX-Deploy no lo guarda en ningún archivo'))
  return c
}

function holDestination(f: Facts): DoctorCheck[] {
  const kit = `${f.config.outDir}/altas/hol-plugins.md`
  const n = sentenceCount(f.config.description)
  const c = [
    repoCheck(f),
    ...repoScopeChecks(f, 'HOL'),
    ...licenseChecks(f),
    check(f.holReadme.name, f.holReadme.ok ? 'ok' : 'fail', f.holReadme.detail),
    n > 1
      ? check('descripción de una frase', 'warn', `"description" tiene ${n} frases y HOL pide una: acórtala en ax.config.json`)
      : check('descripción de una frase', 'ok', f.config.description),
    ...f.repoKit.map((k) => check(k.name, k.ok ? 'ok' : 'warn', k.detail)),
  ]
  if (!f.gh.installed) {
    c.push(check('GitHub CLI (gh)', 'manual', 'no está instalado (opcional): el pull request se abre también desde la web de GitHub con tu cuenta, como explica el kit; o instala gh (brew install gh)'))
  } else if (f.gh.user) {
    c.push(check('GitHub CLI (gh)', 'ok', `sesión iniciada como ${f.gh.user}`))
  } else {
    c.push(check('GitHub CLI (gh)', 'manual', 'sin sesión (opcional): ejecuta "gh auth login" o abre el pull request desde la web de GitHub, como explica el kit'))
  }
  c.push(check('pull request', 'manual', `ábrelo tú con la línea y los pasos de ${kit}; HOL lo fusiona si pasa su CI y un escaneo del código con nota ≥ 75, más revisión humana`))
  return c
}

function githubRegistryDestination(f: Facts): DoctorCheck[] {
  return [
    registryPublishedCheck(f),
    repoCheck(f),
    ...repoScopeChecks(f, 'GitHub MCP Registry'),
    check('petición de alta', 'manual', `es curado a mano: publica el texto de ${f.config.outDir}/altas/github-mcp-registry.md como comentario en ${GITHUB_MCP_DISCUSSION}`),
  ]
}

function mcpSoDestination(f: Facts): DoctorCheck[] {
  return [
    repoCheck(f),
    ...repoScopeChecks(f, 'mcp.so'),
    check('cuenta de mcp.so', 'manual', `necesitas una cuenta de mcp.so; el alta se hace a mano en ${MCP_SO_SUBMIT} con los datos de ${f.config.outDir}/altas/mcp-so.md (el 2026-12-11 solo mostraba el alta de pago, 69 USD: pagar es decisión tuya)`),
  ]
}

function stateOf(checks: DoctorCheck[]): DestinationReport['state'] {
  if (checks.some((c) => c.status === 'fail')) return 'missing'
  if (checks.some((c) => c.status === 'warn')) return 'warnings'
  return 'ready'
}

/** `ax-deploy doctor`. No lanza por requisitos que faltan (salen en el informe); sí si ax.config.json no es válido. */
export async function doctor(opts: DoctorOptions): Promise<DoctorReport> {
  const f = await gatherFacts(opts)
  const dest = (id: string, name: string, checks: DoctorCheck[]): DestinationReport => ({ id, name, state: stateOf(checks), checks })
  return {
    destinations: [
      dest('npm', 'npm', npmDestination(f)),
      dest('mcp-registry', 'Official MCP Registry', officialRegistryDestination(f)),
      dest('glama', 'Glama', glamaDestination(f)),
      dest('allmcps', 'AllMCPs', allmcpsDestination(f)),
      dest('hol', 'HOL Plugins', holDestination(f)),
      dest('github-mcp', 'GitHub MCP Registry', githubRegistryDestination(f)),
      dest('mcp-so', 'mcp.so', mcpSoDestination(f)),
    ],
    covered: { names: ['MCPfinder', 'PulseMCP', 'mcp-marketplace.io'], published: f.registry.kind === 'found' },
  }
}

const MARK: Record<CheckStatus, string> = { ok: '✔', warn: '⚠', fail: '✖', manual: '•' }

/** Texto para la terminal: detalle por destino y resumen final. */
export function formatDoctorReport(r: DoctorReport): string {
  const lines: string[] = []
  for (const d of r.destinations) {
    lines.push(d.name)
    for (const c of d.checks) lines.push(`  ${MARK[c.status]} ${c.name}: ${c.detail}`)
    lines.push('')
  }
  lines.push(
    `${r.covered.names.join(', ')}: leen del Official MCP Registry, no hace falta darse de alta ${
      r.covered.published ? '(ya publicado allí)' : '(aparecerás cuando publiques en el registro)'
    }.`,
    '',
    'Resumen',
  )
  for (const d of r.destinations) {
    const fails = d.checks.filter((c) => c.status === 'fail').map((c) => c.name)
    const warns = d.checks.filter((c) => c.status === 'warn').map((c) => c.name)
    // Requisitos técnicos cumplidos, pero queda un paso que solo puede dar el constructor (•).
    const yourStep = d.checks.some((c) => c.status === 'manual') ? ' · falta tu paso' : ''
    const text =
      d.state === 'missing'
        ? `✖ falta: ${fails.join(', ')}`
        : d.state === 'warnings'
          ? `⚠ ${yourStep ? 'requisitos OK' : 'listo'}, con avisos: ${warns.join(', ')}${yourStep}`
          : yourStep
            ? `✔ requisitos OK${yourStep}`
            : '✔ listo'
    lines.push(`  ${d.name.padEnd(22)} ${text}`)
  }
  lines.push('', `Leyenda: ✔ bien · ⚠ aviso · ✖ falta · • lo haces tú (no se puede comprobar desde aquí). doctor no ha cambiado nada.`)
  return lines.join('\n')
}
