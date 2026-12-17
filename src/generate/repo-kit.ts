// Archivos para el repositorio del constructor (SPEC §14.4): `SECURITY.md` y `.github/dependabot.yml`. HOL Plugins
// resta 3 puntos por cada uno que falte. `build` los deja en `altas/repositorio/`, con una guía: copiarlos a la raíz
// del repositorio, revisarlos y subirlos a GitHub lo hace el constructor. AX-Deploy no toca su repositorio.
//
// Formatos verificados el 2026-12-17 en sus fuentes oficiales (ver docs/decisiones.md, paso 4.4):
// - SECURITY.md: https://docs.github.com/en/code-security/getting-started/adding-a-security-policy-to-your-repository
// - dependabot.yml: https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference
// - Lo que mira HOL: checks/security.py y checks/operational_security.py de https://github.com/hashgraph-online/hol-guard
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import type { AxConfig } from '../core/config.js'
import { findFile, findGitRoot, parseGithubRepo } from '../core/repo-files.js'
import type { KitCheck } from './altas.js'
import { ALTAS_DIR } from './glama.js'

export const SECURITY_FILE = 'SECURITY.md'
export const DEPENDABOT_FILE = '.github/dependabot.yml'
/** Carpeta, dentro de `altas/`, que imita la raíz del repositorio. */
export const REPO_KIT_DIR = 'repositorio'
export const REPO_KIT_GUIDE = 'repositorio.md'

const DEPENDABOT_FILES = [DEPENDABOT_FILE, '.github/dependabot.yaml']
/** HOL busca esto en dependabot.yml si el repositorio tiene workflows (DEPENDABOT_ECOSYSTEM_RE, 2026-12-17). */
const GITHUB_ACTIONS_RE = /package-ecosystem:\s*["']?github-actions["']?/i

const rootOf = (cwd: string) => findGitRoot(cwd) ?? resolve(cwd)

function hasWorkflows(root: string): boolean {
  try {
    return readdirSync(join(root, '.github', 'workflows')).some((f) => /\.ya?ml$/.test(f))
  } catch {
    return false
  }
}

/** `SECURITY.md` en inglés, como el resto de textos públicos. undefined si falta la URL del repositorio. */
export function securityMd(config: AxConfig): string | undefined {
  const repo = parseGithubRepo(config.repository)
  if (!repo) return undefined
  return [
    '# Security policy',
    '',
    '## Supported versions',
    '',
    `Only the latest version of \`${config.name}\` on npm gets security fixes. To see which one it is, run`,
    `\`npm view ${config.name} version\`.`,
    '',
    '## Reporting a vulnerability',
    '',
    'Please do not share the details in a public issue.',
    '',
    `1. Open ${repo.url}/security/advisories and click **Report a vulnerability**. Only the maintainers can read it.`,
    `2. If you do not see that button, open an issue at ${repo.url}/issues that only asks for a private contact, with no`,
    '   details about the problem.',
    '',
    'Include the version you use, how to reproduce the problem and what it allows. Never include license keys, passwords',
    'or other secrets.',
    '',
  ].join('\n')
}

/**
 * `dependabot.yml` solo con lo que hay en el repositorio: GitHub pide que exista un manifiesto por cada bloque.
 * undefined si no hay nada que vigilar (ni package.json ni workflows).
 */
export function dependabotYml(cwd: string): string | undefined {
  const root = rootOf(cwd)
  const block = (what: string, ecosystem: string, directory: string) => [
    `  # ${what}`,
    `  - package-ecosystem: "${ecosystem}"`,
    `    directory: ${JSON.stringify(directory)}`,
    '    schedule:',
    '      interval: "weekly"',
  ]
  const blocks: string[][] = []
  const npmDir = [resolve(cwd), root].find((d) => existsSync(join(d, 'package.json')))
  if (npmDir) {
    const bun = existsSync(join(npmDir, 'bun.lock'))
    blocks.push(block('Libraries in package.json', bun ? 'bun' : 'npm', `/${relative(root, npmDir).split(sep).join('/')}`))
  }
  if (hasWorkflows(root)) blocks.push(block('Actions used in .github/workflows', 'github-actions', '/'))
  if (blocks.length === 0) return undefined
  return ['# Dependabot opens a pull request when an update is available. Nothing changes until you merge it.', 'version: 2', 'updates:', ...blocks.flat(), ''].join('\n')
}

/** Si los dos archivos están en la copia local del repositorio y sirven para HOL. Lo usan `build` y `doctor`. */
export function repoKitChecks(cwd: string, config: AxConfig): KitCheck[] {
  const root = rootOf(cwd)
  const kit = `${config.outDir}/${ALTAS_DIR}`
  const howTo = (file: string) => `"ax-deploy build" lo deja en ${kit}/${REPO_KIT_DIR}/${file}; los pasos para copiarlo, en ${kit}/${REPO_KIT_GUIDE}`
  const c = (name: string, ok: boolean, detail: string): KitCheck => ({ name, ok, detail })
  const out: KitCheck[] = []

  const elsewhere = findFile(root, [`.github/${SECURITY_FILE}`, `docs/${SECURITY_FILE}`])
  if (existsSync(join(root, SECURITY_FILE))) out.push(c(SECURITY_FILE, true, 'encontrado en la raíz del repositorio (comprueba que esté subido a GitHub)'))
  else if (elsewhere) out.push(c(SECURITY_FILE, false, `está en ${elsewhere}: a GitHub le vale, pero HOL solo mira la raíz del repositorio y resta 3 puntos. Muévelo a la raíz`))
  else if (!parseGithubRepo(config.repository)) out.push(c(SECURITY_FILE, false, 'falta (HOL resta 3 puntos). Para generarlo, añade "repository" a ax.config.json con la URL https://github.com/<dueño>/<repo>'))
  else out.push(c(SECURITY_FILE, false, `falta en la raíz del repositorio (HOL resta 3 puntos): ${howTo(SECURITY_FILE)}`))

  const found = findFile(root, DEPENDABOT_FILES)
  if (found && hasWorkflows(root) && !GITHUB_ACTIONS_RE.test(readFileSync(join(root, found), 'utf8'))) {
    out.push(c(DEPENDABOT_FILE, false, `${found} no vigila tus workflows (HOL resta 3 puntos): añádele el bloque "github-actions" de ${kit}/${REPO_KIT_DIR}/${DEPENDABOT_FILE}`))
  } else if (found) out.push(c(DEPENDABOT_FILE, true, `encontrado: ${found} (comprueba que esté subido a GitHub)`))
  else if (!dependabotYml(cwd)) out.push(c(DEPENDABOT_FILE, true, 'no hace falta todavía: no hay package.json ni workflows que vigilar'))
  else out.push(c(DEPENDABOT_FILE, false, `falta en el repositorio (HOL resta 3 puntos): ${howTo(DEPENDABOT_FILE)}`))
  return out
}

export interface RepoKit {
  checks: KitCheck[]
  /** Archivos para la raíz del repositorio: ruta relativa → contenido. */
  files: Record<string, string>
  /** Instrucciones, en Markdown. */
  guide: string
}

export function repoKit(cwd: string, config: AxConfig): RepoKit {
  const root = rootOf(cwd)
  const checks = repoKitChecks(cwd, config)
  const security = securityMd(config)
  const dependabot = dependabotYml(cwd)
  const files = { ...(security ? { [SECURITY_FILE]: security } : {}), ...(dependabot ? { [DEPENDABOT_FILE]: dependabot } : {}) }
  const repo = parseGithubRepo(config.repository)

  // Rutas desde la carpeta del proyecto, que es donde se ejecuta ax-deploy. `cp -n` no pisa un archivo que ya exista.
  const up = relative(resolve(cwd), root).split(sep).join('/') || '.'
  const from = `${config.outDir}/${ALTAS_DIR}/${REPO_KIT_DIR}`
  const commands = [
    ...(security && !findFile(root, [SECURITY_FILE, `.github/${SECURITY_FILE}`, `docs/${SECURITY_FILE}`]) ? [`cp -n "${from}/${SECURITY_FILE}" "${up}/${SECURITY_FILE}"`] : []),
    ...(dependabot && !findFile(root, DEPENDABOT_FILES)
      ? [`mkdir -p "${up}/.github"`, `cp -n "${from}/${DEPENDABOT_FILE}" "${up}/${DEPENDABOT_FILE}"`]
      : []),
  ]
  const lines = [
    `# Archivos para tu repositorio: ${config.title ?? config.name}`,
    '',
    'Generado por `ax-deploy build`. AX-Deploy no toca tu repositorio: estos archivos los copias, los revisas y los',
    'subes tú. HOL Plugins resta 3 puntos por cada uno que falte.',
    '',
    `- \`${SECURITY_FILE}\`: dice a quien encuentre un fallo de seguridad cómo avisarte en privado.`,
    `- \`${DEPENDABOT_FILE}\`: pide a GitHub que mire cada semana si lo que usa tu proyecto tiene versiones nuevas.`,
    '',
    '## Estado (comprobado sin red)',
    '',
    ...checks.map((k) => `- ${k.ok ? '✔' : '✖'} ${k.name}: ${k.detail}`),
    '',
    '## Pasos',
    '',
    ...(commands.length > 0
      ? [
          '1. En la terminal, desde la carpeta de tu proyecto (donde está `ax.config.json`). No sustituye archivos que ya',
          '   tengas:',
          '',
          '   ```bash',
          ...commands.map((l) => `   ${l}`),
          '   ```',
          '',
          `   Si los copias a mano: \`.github\` es una carpeta oculta. En el Finder de macOS se ve con Cmd + Mayús + punto.`,
        ]
      : ['1. No hay nada que copiar: mira el estado de arriba.']),
    ...(security
      ? [
          `2. Lee \`${SECURITY_FILE}\` antes de subirlo, porque habla en tu nombre: dice que solo arreglas fallos de seguridad en`,
          '   la última versión. Cámbialo si no es así.',
          `3. Activa los avisos privados: en ${repo?.url}, **Settings** → **Advanced Security** →`,
          '   «Private vulnerability reporting» → **Enable**. Sin esto, nadie verá el botón «Report a vulnerability».',
        ]
      : ['2. Falta `"repository"` en ax.config.json: añádelo y repite `ax-deploy build` para generar `SECURITY.md`.', '3. Copia entonces `SECURITY.md` como dice el paso 1.']),
    '4. Súbelos a la rama principal de GitHub (commit y push). Dependabot solo lee el archivo de esa rama.',
    '',
    '## Qué hará Dependabot',
    '',
    'Abrirá pull requests en tu repositorio cuando haya versiones nuevas; por defecto, para al llegar a 5 abiertos. No cambia',
    'nada hasta que tú los aceptas, y aceptarlos no publica nada en npm: para eso hay que repetir `build`, `test` y `publish`.',
    '',
    'Si más adelante añades workflows en `.github/workflows`, ejecuta otra vez `ax-deploy doctor`: te dirá si falta vigilarlos.',
    '',
    'Documentación de GitHub:',
    'https://docs.github.com/en/code-security/getting-started/adding-a-security-policy-to-your-repository ·',
    'https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference',
    '',
  ]
  return { checks, files, guide: lines.join('\n') }
}
