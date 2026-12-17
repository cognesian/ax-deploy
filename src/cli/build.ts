import { existsSync } from 'node:fs'
import { chmod, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as esbuild from 'esbuild'
import { loadConfig, type AxConfig } from '../core/config.js'
import { assistedKits, type KitCheck } from '../generate/altas.js'
import type { ToolInfo } from '../generate/describe.js'
import { ALTAS_DIR, GLAMA_JSON_FILE, glamaKit, type GlamaCheck } from '../generate/glama.js'
import { llmsFullTxt } from '../generate/llms-full.js'
import { LLMS_FULL_FILE, llmsTxt } from '../generate/llms-txt.js'
import { noticesText, packageRootsFromInputs, readPackage } from '../generate/notices.js'
import { NOTICES_FILE, SERVER_FILE, packageJson } from '../generate/package-json.js'
import { readmeMd } from '../generate/readme.js'
import { REPO_KIT_DIR, REPO_KIT_GUIDE, repoKit } from '../generate/repo-kit.js'
import { serverJson } from '../generate/server-json.js'
import { skillMd, skillName } from '../generate/skill-md.js'

/** Archivo marca que deja `build`: solo se vacía una carpeta de salida que la tenga. */
export const BUILD_MARKER = '.ax-deploy-build'

export interface BuildOptions {
  /** Carpeta del proyecto del constructor (donde está ax.config.json). */
  cwd: string
  /** Sustituye a `outDir` de la configuración (útil en tests). */
  outDir?: string
}

export interface BuildResult {
  outDir: string
  /** Archivos generados, relativos a `outDir`, en orden alfabético. */
  files: string[]
  tools: ToolInfo[]
  /** Librerías incluidas en server.js (nombre@versión). */
  bundled: string[]
  /** Kit de alta en Glama (§12.2): requisitos comprobados sin red y si se generó glama.json. */
  glama: { checks: GlamaCheck[]; json: boolean }
  /** Kit de altas asistidas (§12.4): una guía por destino en `altas/`, con sus requisitos comprobados sin red. */
  kits: { id: string; name: string; file: string; checks: KitCheck[] }[]
  /** SECURITY.md y dependabot.yml para el repositorio del constructor (§14.4): guía y si ya los tiene. */
  repo: { file: string; checks: KitCheck[] }
}

/** Raíz del paquete ax-deploy (sirve igual desde `src/cli` en desarrollo que desde `dist/cli` instalado). */
const OWN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

/**
 * Orden de búsqueda de los módulos propios. Instalado (este archivo es .js) se usa `dist`; en desarrollo (este
 * archivo es .ts, p. ej. en los tests) se usa `src` primero, para no empaquetar una compilación vieja de `dist`.
 */
const OWN_SOURCES = (
  import.meta.url.endsWith('.ts')
    ? [
        ['src', '.ts'],
        ['dist', '.js'],
      ]
    : [
        ['dist', '.js'],
        ['src', '.ts'],
      ]
) as readonly (readonly [string, string])[]

/** Ruta a un módulo propio, en .js (instalado) o .ts (desarrollo). */
function ownModule(relFromSrc: string): string {
  for (const [dir, ext] of OWN_SOURCES) {
    const p = join(OWN_ROOT, dir, `${relFromSrc}${ext}`)
    if (existsSync(p)) return p
  }
  throw new Error(`No encuentro el módulo interno ${relFromSrc}.`)
}

/** Opciones comunes de esbuild: un único archivo ESM para Node 22, con `require` disponible para librerías CJS. */
function esbuildOptions(cwd: string, entry: string): esbuild.BuildOptions {
  return {
    stdin: { contents: entry, resolveDir: cwd, sourcefile: 'ax-entry.ts', loader: 'ts' },
    absWorkingDir: cwd,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    // El constructor importa `ax-deploy`: se resuelve a esta misma copia, para que coincida con la del runtime.
    alias: { 'ax-deploy': ownModule('index') },
    legalComments: 'eof',
    absPaths: ['metafile'],
    metafile: true,
    logLevel: 'silent',
    banner: {
      js: [
        '#!/usr/bin/env node',
        "import { createRequire as __axCreateRequire } from 'node:module';",
        'const require = __axCreateRequire(import.meta.url);',
      ].join('\n'),
    },
  }
}

/** Mensaje legible a partir de un fallo de esbuild. */
function esbuildError(e: unknown, toolsFile: string): Error {
  const errors = (e as { errors?: esbuild.Message[] }).errors
  if (!errors?.length) return e instanceof Error ? e : new Error(String(e))
  const detail = errors
    .map((m) => (m.location ? `${m.location.file}:${m.location.line}: ${m.text}` : m.text))
    .join('\n')
  return new Error(`No se pudo empaquetar ${toolsFile}:\n${detail}`)
}

/** Carga las herramientas (empaquetadas en un archivo temporal) y devuelve su descripción para la documentación. */
async function describeProject(cwd: string, toolsPath: string, toolsFile: string): Promise<ToolInfo[]> {
  const entry = [
    `import tools from ${JSON.stringify(toolsPath)}`,
    `import { describeTools } from ${JSON.stringify(ownModule('generate/describe'))}`,
    `if (!Array.isArray(tools)) throw new Error(${JSON.stringify(
      `${toolsFile} debe exportar por defecto una lista: export default [defineTool({...}), ...]`,
    )})`,
    'export default describeTools(tools)',
  ].join('\n')
  const tmp = await mkdtemp(join(tmpdir(), 'ax-describe-'))
  try {
    const outfile = join(tmp, 'describe.mjs')
    try {
      await esbuild.build({ ...esbuildOptions(cwd, entry), outfile })
    } catch (e) {
      throw esbuildError(e, toolsFile)
    }
    const mod = (await import(pathToFileURL(outfile).href)) as { default: ToolInfo[] }
    return mod.default
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
}

/** Prepara la carpeta de salida. Nunca vacía una carpeta con contenido que no generó `build`. */
async function prepareOutDir(cwd: string, outDir: string): Promise<void> {
  const rel = relative(outDir, cwd)
  if (outDir === cwd || rel === '' || (!rel.startsWith('..') && !rel.startsWith(sep))) {
    throw new Error(`La carpeta de salida no puede ser el proyecto ni contenerlo: ${outDir}`)
  }
  if (existsSync(outDir)) {
    const entries = await readdir(outDir)
    if (entries.length > 0 && !entries.includes(BUILD_MARKER)) {
      throw new Error(`${outDir} ya tiene archivos que no generó ax-deploy. Bórrala tú o cambia "outDir".`)
    }
    await rm(outDir, { recursive: true, force: true })
  }
  await mkdir(outDir, { recursive: true })
}

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`

/**
 * `ax-deploy build`: lee ax.config.json y ax.tools.ts y genera en la carpeta de salida un paquete npm listo para
 * `npx`: servidor MCP por stdio (un único server.js), package.json, server.json, llms.txt, llms-full.txt, SKILL.md,
 * README.md y THIRD_PARTY_NOTICES.txt con las licencias de las librerías incluidas. Además, fuera del paquete, el kit de altas en
 * `altas/`: Glama (glama.json y los datos del formulario), HOL Plugins, GitHub MCP Registry y mcp.so, y los archivos que
 * el constructor copia a su repositorio (SECURITY.md y .github/dependabot.yml).
 */
export async function build(opts: BuildOptions): Promise<BuildResult> {
  const cwd = resolve(opts.cwd)
  const config: AxConfig = await loadConfig(cwd)
  const toolsPath = resolve(cwd, config.toolsFile)
  if (!existsSync(toolsPath)) throw new Error(`No encuentro ${config.toolsFile} en ${cwd}.`)

  const tools = await describeProject(cwd, toolsPath, config.toolsFile)
  if (tools.length === 0) throw new Error(`${config.toolsFile} no declara ninguna herramienta.`)
  const paid = tools.filter((t) => t.tier === 'paid').map((t) => t.name)
  if (paid.length > 0 && !config.billing) {
    throw new Error(
      `Hay herramientas de pago (${paid.join(', ')}) pero ax.config.json no tiene "billing". Añade los datos ` +
        'públicos de tu cobro. Con Polar: provider "polar", organizationId, checkoutUrl y price. Con tu propio cobro: ' +
        'provider "custom", productId, validateUrl y paymentOptions.',
    )
  }

  const outDir = resolve(cwd, opts.outDir ?? config.outDir)
  await prepareOutDir(cwd, outDir)

  const meta = { name: config.name, version: config.version, rulesetVersion: config.rulesetVersion, title: config.title }
  const entry = [
    `import tools from ${JSON.stringify(toolsPath)}`,
    `import { serve } from ${JSON.stringify(ownModule('generate/mcp-server'))}`,
    // Solo datos públicos del cobro (identificadores, direcciones y enlaces de compra): server.js corre en casa del comprador.
    `serve(tools, ${JSON.stringify(meta)}, ${JSON.stringify(paid.length > 0 ? config.billing : undefined) ?? 'undefined'})`,
  ].join('\n')
  let result: esbuild.BuildResult<{ metafile: true }>
  try {
    result = (await esbuild.build({
      ...esbuildOptions(cwd, entry),
      outfile: join(outDir, SERVER_FILE),
    })) as esbuild.BuildResult<{ metafile: true }>
  } catch (e) {
    throw esbuildError(e, config.toolsFile)
  }
  await chmod(join(outDir, SERVER_FILE), 0o755)

  // Licencias: cada paquete de node_modules que entró en server.js, más ax-deploy (su runtime va dentro).
  const roots = packageRootsFromInputs(Object.keys(result.metafile.inputs), cwd)
  if (!roots.includes(OWN_ROOT)) roots.push(OWN_ROOT)
  const packages = await Promise.all(roots.map(readPackage))

  const skillFile = join('skills', skillName(config.name), 'SKILL.md')
  // Kit de altas (§12.2 y §12.4): fuera del paquete npm (no está en "files" del package.json generado).
  const glama = glamaKit(cwd, config)
  const kits = assistedKits(cwd, config)
  const repo = repoKit(cwd, config)
  const outputs: Record<string, string> = {
    [BUILD_MARKER]: 'Carpeta generada por ax-deploy build. Se borra y se vuelve a crear en cada build.\n',
    'package.json': json(packageJson(config)),
    'server.json': json(serverJson(config, tools)),
    'llms.txt': llmsTxt(config, tools),
    [LLMS_FULL_FILE]: llmsFullTxt(config, tools),
    'README.md': readmeMd(config, tools),
    [skillFile]: skillMd(config, tools),
    [NOTICES_FILE]: noticesText(packages, SERVER_FILE),
    [join(ALTAS_DIR, 'glama.md')]: glama.guide,
    ...(glama.json ? { [join(ALTAS_DIR, GLAMA_JSON_FILE)]: json(glama.json) } : {}),
    ...Object.fromEntries(kits.map((k) => [join(ALTAS_DIR, k.file), k.guide])),
    [join(ALTAS_DIR, REPO_KIT_GUIDE)]: repo.guide,
    ...Object.fromEntries(Object.entries(repo.files).map(([f, text]) => [join(ALTAS_DIR, REPO_KIT_DIR, f), text])),
  }
  for (const [file, text] of Object.entries(outputs)) {
    await mkdir(dirname(join(outDir, file)), { recursive: true })
    await writeFile(join(outDir, file), text, 'utf8')
  }

  const files = [SERVER_FILE, ...Object.keys(outputs)].filter((f) => f !== BUILD_MARKER).sort()
  const bundled = [...new Set(packages.map((p) => `${p.name}@${p.version}`))].sort()
  return {
    outDir,
    files,
    tools,
    bundled,
    glama: { checks: glama.checks, json: Boolean(glama.json) },
    kits: kits.map(({ id, name, file, checks }) => ({ id, name, file: join(ALTAS_DIR, file), checks })),
    repo: { file: join(ALTAS_DIR, REPO_KIT_GUIDE), checks: repo.checks },
  }
}
