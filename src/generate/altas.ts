// Kit de altas asistidas (SPEC §12.4): HOL Plugins, GitHub MCP Registry y mcp.so. `build` deja en `ax-dist/altas/`
// lo necesario para que el constructor haga cada alta; AX-Deploy no envía nada (ni PR, ni mensajes, ni formularios).
//
// Formatos verificados el 2026-12-11 en sus fuentes oficiales (ver docs/decisiones.md, paso 3.4):
// - HOL Plugins: CONTRIBUTING.md y scripts/validate-contribution.py y check-alphabetical.py de
//   https://github.com/hashgraph-online/awesome-ai-plugins
// - GitHub MCP Registry: https://github.com/github/github-mcp-server/discussions/1257 (curado a mano)
// - mcp.so: formulario de https://mcp.so/submit (tipo «MCP Server»: Repository URL y Name)
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AxConfig } from '../core/config.js'
import { findGitRoot, parseGithubRepo, projectSubdir } from '../core/repo-files.js'

export interface KitCheck {
  name: string
  ok: boolean
  /** Qué se vio o qué hacer para arreglarlo. */
  detail: string
}

export interface AltaKit {
  /** Identificador del destino (el mismo que usa `doctor`). */
  id: 'hol' | 'github-mcp' | 'mcp-so'
  name: string
  /** Archivo de la guía dentro de `altas/`. */
  file: string
  checks: KitCheck[]
  /** Instrucciones y datos, en Markdown. */
  guide: string
}

export const HOL_REPO = 'hashgraph-online/awesome-ai-plugins'
export const HOL_SECTIONS = ['### Tools & Integrations', '### Development & Workflow'] as const
export const GITHUB_MCP_DISCUSSION = 'https://github.com/github/github-mcp-server/discussions/1257'
export const MCP_SO_SUBMIT = 'https://mcp.so/submit?type=server'
const MCP_REGISTRY = 'https://registry.modelcontextprotocol.io/v0.1'

/**
 * Lo que el CI de HOL acepta como prueba de que un repositorio es una extensión para agentes cuando no hay manifiesto
 * de plugin: su README.md (en la raíz) tiene que mencionar, entre otras, «MCP server» o «Model Context Protocol».
 * Copiado de INSTALL_EVIDENCE_RE en scripts/validate-contribution.py (2026-12-11).
 */
export const HOL_README_EVIDENCE =
  /(?:npx\s+skills\s+add|agent\s+skills?|mcp\s+server|model\s+context\s+protocol|(?:claude|codex|grok|kimi|herdr|opencode)\s+plugin|dsh\s+plugin)/i

const c = (name: string, ok: boolean, detail: string): KitCheck => ({ name, ok, detail })

/** Frases de un texto (cuenta los finales `.`, `!` o `?` seguidos de espacio o del final). */
export function sentenceCount(text: string): number {
  return (text.trim().match(/[.!?](?=\s|$)/g) ?? []).length || 1
}

/** Comprobaciones comunes: URL del repositorio y que la herramienta no esté en una subcarpeta. */
function repoChecks(cwd: string, config: AxConfig, who: string): KitCheck[] {
  const repo = parseGithubRepo(config.repository)
  const out = [
    repo
      ? c('repositorio', true, repo.url)
      : c(
          'repositorio',
          false,
          config.repository
            ? `"${config.repository}" no es la raíz de un repositorio: ${who} pide la URL https://github.com/<dueño>/<repo>, sin carpetas`
            : 'añade "repository" a ax.config.json con la URL https://github.com/<dueño>/<repo>',
        ),
  ]
  const sub = projectSubdir(cwd)
  if (sub !== undefined) out.push(repoScopeCheck(sub, who))
  return out
}

/** Aviso si la herramienta está en una subcarpeta de su repositorio (lo usa también `doctor`). */
export function repoScopeCheck(sub: string, who: string): KitCheck {
  return sub
    ? c(
        'repositorio solo de la herramienta',
        false,
        `la herramienta está en la subcarpeta "${sub}" de su repositorio y ${who} lista el repositorio entero (su README, su licencia y todo su código). Mejor un repositorio público propio para la herramienta`,
      )
    : c('repositorio solo de la herramienta', true, 'la herramienta está en la raíz de su repositorio')
}

/** README.md de la raíz del repositorio y si HOL lo acepta como prueba de que es un servidor MCP. */
export function holReadmeCheck(cwd: string): KitCheck {
  const root = findGitRoot(cwd) ?? cwd
  const file = join(root, 'README.md')
  if (!existsSync(file)) {
    return c('README.md con «MCP server»', false, 'HOL lee el README.md de la raíz del repositorio: escríbelo con las instrucciones de instalación y configuración MCP')
  }
  // El README no es un secreto: se lee para buscar las palabras que busca el CI de HOL.
  return HOL_README_EVIDENCE.test(readFileSync(file, 'utf8'))
    ? c('README.md con «MCP server»', true, 'el README.md de la raíz lo presenta como servidor MCP')
    : c('README.md con «MCP server»', false, 'el CI de HOL no verá que es un servidor MCP: di en el README.md de la raíz que es un «MCP server» y cómo instalarlo y configurarlo')
}

/** Descripción para catálogos: una frase que acaba en punto. */
function sentence(text: string): string {
  const t = text.trim()
  return /[.!?]$/.test(t) ? t : `${t}.`
}

// ---------- HOL Plugins ----------

/** Línea exacta para la sección del README de awesome-ai-plugins, o undefined si falta la URL del repositorio. */
export function holLine(config: AxConfig): string | undefined {
  const repo = parseGithubRepo(config.repository)
  if (!repo) return undefined
  return `- [${config.title ?? config.name}](${repo.url}) - MCP server: ${sentence(config.description)}`
}

export function holKit(cwd: string, config: AxConfig): AltaKit {
  const name = config.title ?? config.name
  const line = holLine(config)
  const repo = parseGithubRepo(config.repository)
  const checks: KitCheck[] = [
    ...repoChecks(cwd, config, 'HOL'),
    /[\]\n]/.test(name)
      ? c('nombre', false, `"${name}" no puede llevar "]": cambia "title" en ax.config.json`)
      : c('nombre', true, name),
    sentenceCount(config.description) > 1
      ? c('descripción de una frase', false, `"${config.description}" tiene ${sentenceCount(config.description)} frases y HOL pide una: acórtala en "description" de ax.config.json`)
      : c('descripción de una frase', true, sentence(config.description)),
    holReadmeCheck(cwd),
  ]
  const claim = repo ? `https://hol.org/guard/plugins?claim=${encodeURIComponent(`${repo.owner}/${repo.name}`)}` : undefined
  const prBody = [
    `Adds ${name}${repo ? ` (${repo.url})` : ''} to Community Plugins → ${HOL_SECTIONS[0].slice(4)}.`,
    '',
    `- What it is: MCP server (stdio, npm package \`${config.name}\`). ${sentence(config.description)}`,
    `- Repository: ${repo?.url ?? '(missing "repository" in ax.config.json)'}`,
    `- Install: \`npx -y ${config.name}\` (MCP configuration in the repository README)`,
    `- Verification: <say how you tested it, e.g. "listed and called its tools from Claude Code">`,
  ]
  const lines = [
    `# Alta en HOL Plugins: ${name}`,
    '',
    'Generado por `ax-deploy build`. AX-Deploy no abre el pull request: lo abres tú con tu cuenta de GitHub.',
    `HOL lista los servidores MCP en el README de https://github.com/${HOL_REPO} y su registro`,
    '(https://hol.org/registry/plugins) se alimenta de esa lista.',
    '',
    '## Requisitos (comprobados sin red)',
    '',
    ...checks.map((k) => `- ${k.ok ? '✔' : '✖'} ${k.name}: ${k.detail}`),
    '',
    'Ejecuta `ax-deploy doctor` para comprobar además que el repositorio es público.',
    '',
    '## La línea que hay que añadir',
    '',
    line
      ? ['```markdown', line, '```'].join('\n')
      : 'Falta `"repository"` en ax.config.json: sin la URL del repositorio no hay línea.',
    '',
    'Formato (CONTRIBUTING.md de HOL): `- [Nombre](https://github.com/<dueño>/<repo>) - Descripción (una frase).` Los',
    'servidores MCP empiezan la descripción por `MCP server: ` y van en su categoría temática, no en una sección propia.',
    '',
    '## Pasos',
    '',
    `1. Abre https://github.com/${HOL_REPO}/blob/main/README.md y pulsa el lápiz («Edit this file»): GitHub crea tu`,
    '   copia (fork) del repositorio.',
    `2. Dentro de \`## Community Plugins\`, busca la sección \`${HOL_SECTIONS[0]}\` (o \`${HOL_SECTIONS[1]}\` si tu`,
    '   herramienta es para programar) y pega la línea **en orden alfabético por el nombre** (sin distinguir mayúsculas):',
    '   su CI lo comprueba con `scripts/check-alphabetical.py`.',
    `3. Pulsa «Commit changes…» → «Propose changes» y abre el pull request con el título \`Add ${name}\` y este texto:`,
    '',
    '   ```markdown',
    ...prBody.map((l) => (l ? `   ${l}` : '')),
    '   ```',
    '',
    '   Con la terminal y `gh` (opcional): `gh repo fork ' + HOL_REPO + ' --clone`, edita README.md, comprueba el orden',
    '   con `python3 scripts/check-alphabetical.py README.md`, haz commit y `gh pr create`.',
    '4. Qué pasa después: su CI comprueba el formato, la sección y que el repositorio sea un servidor MCP (por el',
    '   README.md); después HOL clona y escanea tu repositorio y exige una nota de **75 o más**, y una persona lo revisa.',
    '   Resta 3 puntos si falta `SECURITY.md` y otros 3 si falta `.github/dependabot.yml`: los tienes hechos, con los pasos',
    '   para copiarlos, en `repositorio.md` (junto a este archivo).',
    '   Si es tu primer PR allí, GitHub puede mostrar «action_required» hasta que un responsable apruebe la ejecución.',
    ...(claim
      ? [
          `5. Cuando lo fusionen, reclama la ficha (gratis, con tu cuenta de GitHub): ${claim}`,
        ]
      : []),
    '',
  ]
  return { id: 'hol', name: 'HOL Plugins', file: 'hol-plugins.md', checks, guide: lines.join('\n') }
}

// ---------- GitHub MCP Registry ----------

/** Texto de la petición de alta (en inglés: se publica en GitHub). */
export function githubMcpRequest(config: AxConfig): string {
  const repo = parseGithubRepo(config.repository)
  const verify = `${MCP_REGISTRY}/servers/${encodeURIComponent(config.mcpName)}/versions/latest`
  return [
    `**Onboarding request: ${config.mcpName}**`,
    '',
    `- Registry name: \`${config.mcpName}\``,
    `- Version: ${config.version} (active and latest in the Official MCP Registry)`,
    `- Package: npm \`${config.name}\`, stdio transport (\`npx -y ${config.name}\`)`,
    config.billing
      ? '- Auth: none to install; paid tools return PAYMENT_REQUIRED with a checkout link and unlock with a license key in `AX_LICENSE_KEY`'
      : '- Auth: none',
    `- Repository: ${repo?.url ?? config.repository ?? '(missing)'}`,
    `- License: ${config.license ?? '(missing)'}`,
    `- Description: ${sentence(config.description)}`,
    '',
    'Verify in the Official MCP Registry:',
    '',
    '```bash',
    `curl -s "${verify}"`,
    '```',
  ].join('\n')
}

export function githubMcpKit(cwd: string, config: AxConfig): AltaKit {
  const checks: KitCheck[] = [
    ...repoChecks(cwd, config, 'GitHub MCP Registry'),
    config.license
      ? c('licencia', true, config.license)
      : c('licencia', false, 'añade "license" a ax.config.json con un identificador SPDX (p. ej. "MIT" o "Apache-2.0")'),
  ]
  const lines = [
    `# Alta en GitHub MCP Registry: ${config.title ?? config.name}`,
    '',
    'Generado por `ax-deploy build`. AX-Deploy no envía la petición: la publicas tú con tu cuenta de GitHub.',
    '',
    'El GitHub MCP Registry (https://github.com/mcp) es una lista **curada a mano**. Según la respuesta aceptada de',
    'GitHub (2026-05-19), dar de alta un servidor nuevo sigue siendo manual, y una vez dentro las versiones nuevas se',
    'sincronizan solas desde el Official MCP Registry. Por eso antes tienes que estar publicado allí',
    '(`ax-deploy publish`).',
    '',
    '## Requisitos (comprobados sin red)',
    '',
    ...checks.map((k) => `- ${k.ok ? '✔' : '✖'} ${k.name}: ${k.detail}`),
    '',
    'Ejecuta `ax-deploy doctor` para comprobar además que el repositorio es público y que la versión está en el',
    'Official MCP Registry.',
    '',
    '## Pasos',
    '',
    `1. Comprueba que \`${config.mcpName}@${config.version}\` ya está en el Official MCP Registry (el comando del final`,
    '   del texto debe devolver esa versión).',
    `2. Abre ${GITHUB_MCP_DISCUSSION} e inicia sesión en GitHub.`,
    '3. Escribe un comentario con este texto (está en inglés porque se publica allí):',
    '',
    '````markdown',
    githubMcpRequest(config),
    '````',
    '',
    '4. Espera la respuesta: GitHub no da plazos. Cuando aparezca en https://github.com/mcp, no hace falta volver a',
    '   pedirlo para las versiones nuevas.',
    '',
    'No hay formulario ni página oficial de alta: ese hilo es donde GitHub ha respondido estas peticiones. El correo',
    'partnerships@github.com que se citaba antes no aparece en el hilo; no está confirmado que siga siendo un canal.',
    '',
  ]
  return { id: 'github-mcp', name: 'GitHub MCP Registry', file: 'github-mcp-registry.md', checks, guide: lines.join('\n') }
}

// ---------- mcp.so ----------

export function mcpSoKit(cwd: string, config: AxConfig): AltaKit {
  const name = config.title ?? config.name
  const repo = parseGithubRepo(config.repository)
  const checks: KitCheck[] = [
    ...repoChecks(cwd, config, 'mcp.so'),
    name.length >= 2 && name.length <= 120
      ? c('nombre', true, name)
      : c('nombre', false, `"${name}": mcp.so pide de 2 a 120 caracteres; cambia "title" en ax.config.json`),
  ]
  const lines = [
    `# Alta en mcp.so: ${name}`,
    '',
    'Generado por `ax-deploy build`. AX-Deploy no envía el formulario: lo envías tú con tu cuenta de mcp.so (pide',
    'iniciar sesión al enviarlo).',
    '',
    '## Requisitos (comprobados sin red)',
    '',
    ...checks.map((k) => `- ${k.ok ? '✔' : '✖'} ${k.name}: ${k.detail}`),
    '',
    '## Pasos',
    '',
    `1. Abre ${MCP_SO_SUBMIT} (pestaña «MCP Server») e inicia sesión.`,
    '2. Rellena:',
    '',
    '   | Campo | Valor |',
    '   |---|---|',
    `   | Repository URL (obligatorio) | ${repo?.url ?? '(falta "repository" en ax.config.json)'} |`,
    `   | Name (opcional) | ${name} |`,
    '',
    '3. Antes de enviar, mira qué opción ofrece. El 2026-12-11, sin sesión, la página solo mostraba el alta de pago',
    '   («Paid submission», 69 USD, publicación inmediata), aunque su descripción habla también de «free review».',
    '   **Pagar es decisión tuya**: AX-Deploy no lo necesita. Si solo ves la opción de pago y no quieres pagar, no lo',
    '   envíes.',
    '',
  ]
  return { id: 'mcp-so', name: 'mcp.so', file: 'mcp-so.md', checks, guide: lines.join('\n') }
}

/** Los tres kits asistidos de §12.4, en el orden en que los lista `doctor`. */
export function assistedKits(cwd: string, config: AxConfig): AltaKit[] {
  return [holKit(cwd, config), githubMcpKit(cwd, config), mcpSoKit(cwd, config)]
}
