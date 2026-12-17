// Glama (SPEC §12.2): `glama.json` para la raíz del repositorio y los datos del formulario «Add MCP Server».
// Glama no tiene API de alta: el alta la hace el constructor con su sesión. AX-Deploy no envía nada.
//
// Formato verificado el 2026-12-11 (ver docs/decisiones.md, paso 3.3):
// https://glama.ai/mcp/schemas/server.json · https://glama.ai/blog/2025-07-08-what-is-glamajson · https://glama.ai/mcp/faq
import { relative } from 'node:path'
import type { AxConfig } from '../core/config.js'
import { projectSubdir, repoFiles } from '../core/repo-files.js'
import { repoScopeCheck } from './altas.js'
import { binName } from './describe.js'

export const GLAMA_JSON_FILE = 'glama.json'
export const GLAMA_SCHEMA = 'https://glama.ai/mcp/schemas/server.json'
export const GLAMA_SERVERS_URL = 'https://glama.ai/mcp/servers'
/** Carpeta del kit de altas dentro de la salida de `build` (no entra en el paquete npm: `files` no la incluye). */
export const ALTAS_DIR = 'altas'

/** Contenido de `glama.json`, o undefined si ax.config.json no tiene `maintainers`. */
export function glamaJson(config: AxConfig): { $schema: string; maintainers: string[] } | undefined {
  return config.maintainers ? { $schema: GLAMA_SCHEMA, maintainers: [...config.maintainers] } : undefined
}

/**
 * Qué le falta a un `glama.json` ya escrito para servir, o undefined si está bien. El esquema de Glama exige
 * `maintainers` (lista de usuarios de GitHub sin repetir); además pedimos que no esté vacía, porque si no nadie
 * puede reclamar la ficha.
 */
export function glamaJsonProblem(v: unknown): string | undefined {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return 'no es un objeto JSON'
  const m = (v as Record<string, unknown>).maintainers
  if (!Array.isArray(m)) return 'falta "maintainers" (lista de usuarios de GitHub)'
  if (m.length === 0) return '"maintainers" está vacío'
  if (!m.every((u) => typeof u === 'string' && u.trim() !== '')) return '"maintainers" solo admite usuarios de GitHub (texto)'
  if (new Set(m).size !== m.length) return '"maintainers" tiene usuarios repetidos'
  return undefined
}

export interface GlamaCheck {
  name: string
  ok: boolean
  /** Qué se vio o qué hacer para arreglarlo. */
  detail: string
}

export interface GlamaKit {
  /** Contenido de glama.json, si hay `maintainers`. */
  json?: { $schema: string; maintainers: string[] }
  checks: GlamaCheck[]
  /** Instrucciones y datos del formulario, en Markdown. */
  guide: string
}

/**
 * Requisitos de Glama que se pueden comprobar sin red: licencia declarada y archivo LICENSE, README en la raíz del
 * repositorio, URL del repositorio y `maintainers`. Que GitHub reconozca la licencia y que el repositorio sea público
 * lo comprueba `ax-deploy doctor`.
 */
export function glamaChecks(cwd: string, config: AxConfig): GlamaCheck[] {
  const files = repoFiles(cwd)
  const rel = (p: string) => relative(files.gitRoot ?? cwd, p) || p
  const c = (name: string, ok: boolean, detail: string): GlamaCheck => ({ name, ok, detail })
  const sub = projectSubdir(cwd)
  return [
    config.repository
      ? c('repositorio', true, config.repository)
      : c('repositorio', false, 'añade "repository" a ax.config.json con la URL https://github.com/<usuario>/<repo>: Glama solo admite servidores en GitHub'),
    ...(sub !== undefined ? [repoScopeCheck(sub, 'Glama')] : []),
    config.license
      ? c('licencia', true, `"${config.license}" en ax.config.json`)
      : c('licencia', false, 'añade "license" a ax.config.json con un identificador SPDX (p. ej. "MIT" o "Apache-2.0"): Glama no despliega servidores sin licencia reconocida'),
    files.licenseFile
      ? c('archivo LICENSE', true, rel(files.licenseFile))
      : c('archivo LICENSE', false, 'añade el texto oficial de tu licencia en un archivo LICENSE en la raíz del repositorio'),
    files.readmeFile
      ? c('README', true, `${rel(files.readmeFile)} (raíz del repositorio)`)
      : c('README', false, 'escribe un README.md en la raíz del repositorio (qué hace y cómo instalarlo): Glama lo muestra en la ficha'),
    config.maintainers
      ? c('maintainers', true, config.maintainers.join(', '))
      : c('maintainers', false, 'añade "maintainers": ["<tu usuario de GitHub>"] a ax.config.json y vuelve a ejecutar build para generar glama.json'),
  ]
}

/** Kit de Glama: glama.json, comprobaciones y guía con los datos del formulario. */
export function glamaKit(cwd: string, config: AxConfig): GlamaKit {
  const json = glamaJson(config)
  const checks = glamaChecks(cwd, config)
  const { gitRoot } = repoFiles(cwd)
  const sub = gitRoot ? relative(gitRoot, cwd) : ''
  const name = config.title ?? config.name
  const repo = config.repository ?? '(falta "repository" en ax.config.json)'

  const lines: string[] = [
    `# Alta en Glama: ${name}`,
    '',
    'Generado por `ax-deploy build`. AX-Deploy no envía nada a Glama: el alta la haces tú con tu sesión (Glama no',
    'tiene API de alta).',
    '',
    '## Requisitos (comprobados sin red)',
    '',
    ...checks.map((k) => `- ${k.ok ? '✔' : '✖'} ${k.name}: ${k.detail}`),
    '',
    'Ejecuta `ax-deploy doctor` para comprobar además que el repositorio es público y que GitHub reconoce la licencia.',
    '',
  ]
  if (sub) {
    lines.push(
      '> **Ojo:** tu proyecto está en una subcarpeta del repositorio (`' + sub + '`). Glama mira la **raíz** del',
      '> repositorio: su README, su licencia y su `glama.json`. La ficha será la del repositorio entero.',
      '',
    )
  }
  lines.push('## Pasos', '')
  if (json) {
    lines.push(
      `1. Copia \`${ALTAS_DIR}/${GLAMA_JSON_FILE}\` (está junto a este archivo) a la **raíz** del repositorio, súbelo a`,
      '   GitHub (commit y push) y espera a que Glama sincronice el repositorio. Es obligatorio si el repositorio es de',
      '   una organización; si es de tu cuenta personal, es recomendable. Contenido:',
      '',
      '   ```json',
      ...JSON.stringify(json, null, 2).split('\n').map((l) => `   ${l}`),
      '   ```',
      '',
    )
  } else {
    lines.push(
      '1. Falta `glama.json`: añade `"maintainers": ["<tu usuario de GitHub>"]` a ax.config.json y vuelve a ejecutar',
      '   `ax-deploy build`. Es obligatorio si el repositorio es de una organización.',
      '',
    )
  }
  lines.push(
    '2. Inicia sesión en Glama con tu cuenta de GitHub.',
    `3. Abre ${GLAMA_SERVERS_URL}, pulsa «Add MCP Server» y rellena:`,
    '',
    `   | Campo | Valor |`,
    `   |---|---|`,
    `   | GitHub repository URL | ${repo} |`,
    `   | Name | ${name} |`,
    `   | Description | ${config.description} |`,
    '',
    '4. Cuando Glama haya leído el `glama.json`, entra en la ficha y usa «Claim ownership» para administrarla.',
    '5. Con la ficha ya tuya, en la configuración de su Dockerfile, pon exactamente estos valores (Glama arranca tu servidor',
    '   con ellos; el paquete tiene que estar antes en npm):',
    '',
    '   | Campo | Valor |',
    '   |---|---|',
    `   | Build steps | \`["npm install -g ${config.name}@${config.version}"]\` |`,
    `   | CMD arguments | \`["${binName(config.name)}"]\` |`,
    '',
    '> **En cada publicación:** cambia en Glama la versión de «Build steps». Glama no lo hace por ti: si no la cambias, seguirá',
    `> instalando la ${config.version}. Esta guía trae siempre la versión de tu último \`ax-deploy build\`.`,
    '',
    'Los nombres exactos de los campos del formulario no se pudieron ver sin sesión: según la documentación de Glama',
    'son la URL del repositorio de GitHub, un nombre visible y una descripción corta (https://glama.ai/mcp/faq).',
    '',
  )
  return { ...(json ? { json } : {}), checks, guide: lines.join('\n') }
}
