// `ax-deploy publish`: ensayo por defecto (§3.5). Construye, prueba, comprueba las cuentas y el paquete sin cambiar
// nada fuera de este ordenador y muestra el resumen. Solo publica (npm y después el Official MCP Registry) con
// --confirm o con un «sí» explícito en la terminal, y nunca si alguna comprobación ha fallado.
// Los inicios de sesión son los de cada herramienta (`npm login`, `mcp-publisher login github`): aquí no se lee,
// pide ni guarda ningún token.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { loadConfig } from '../core/config.js'
import { testServer, type TestReport } from './test.js'

/** Resultado de ejecutar un programa externo. */
export interface RunResult {
  code: number
  stdout: string
  stderr: string
}

/**
 * Ejecuta un programa sin shell (los argumentos no se interpretan). `interactive`: hereda la terminal, para que npm
 * pueda pedir el código 2FA; entonces no se captura la salida.
 */
export type Runner = (cmd: string, args: string[], opts: { cwd: string; interactive?: boolean }) => Promise<RunResult>

export const defaultRunner: Runner = (cmd, args, opts) =>
  new Promise((res) => {
    const child = spawn(cmd, args, {
      cwd: opts.cwd,
      stdio: opts.interactive ? 'inherit' : ['ignore', 'pipe', 'pipe'],
      env: process.env,
    })
    let stdout = ''
    let stderr = ''
    child.stdout?.on('data', (d: Buffer) => (stdout += d.toString()))
    child.stderr?.on('data', (d: Buffer) => (stderr += d.toString()))
    child.on('error', (e: NodeJS.ErrnoException) =>
      res({ code: e.code === 'ENOENT' ? 127 : 1, stdout, stderr: stderr || e.message }),
    )
    child.on('close', (code) => res({ code: code ?? 1, stdout, stderr }))
  })

export type StepStatus = 'ok' | 'warn' | 'fail'
export interface PublishStep {
  name: string
  status: StepStatus
  detail: string
}

export interface PublishOptions {
  cwd: string
  outDir?: string
  /** Publica sin preguntar (si todas las comprobaciones pasan). */
  confirm?: boolean
  /** Fuerza el ensayo: nunca publica ni pregunta, aunque haya --confirm. */
  dryRun?: boolean
  /** Pregunta «¿publicar?» tras el resumen. Solo se usa sin --confirm y sin --dry-run. */
  ask?: (summary: string) => Promise<boolean>
  runner?: Runner
  /** Para tests: sustituye a `testServer`. */
  test?: typeof testServer
  /** Para tests: carpeta donde mcp-publisher guarda su sesión. */
  publisherTokenFile?: string
}

export interface PublishReport {
  /** true si se ha publicado de verdad. */
  published: boolean
  /** true si todo está listo para publicar. */
  ready: boolean
  steps: PublishStep[]
  summary: string
  /** Comandos que se ejecutarían (o se ejecutaron) para publicar, en orden. */
  commands: string[]
  outDir: string
}

/** Dónde guarda mcp-publisher su sesión (solo se comprueba que exista; nunca se lee). */
export const PUBLISHER_TOKEN_FILE = join(homedir(), '.config', 'mcp-publisher', 'token.json')

const MCP_PUBLISHER = 'mcp-publisher'

/** Lee la salida JSON de `npm publish --dry-run --json` (un objeto; con workspaces, un objeto por paquete). */
function parsePackJson(stdout: string): { id?: string; files?: { path: string }[]; size?: number } | undefined {
  try {
    const v = JSON.parse(stdout) as Record<string, unknown>
    if (typeof v.id === 'string') return v as never
    const first = Object.values(v)[0]
    return typeof first === 'object' && first !== null ? (first as never) : undefined
  } catch {
    return undefined
  }
}

/** Primera línea útil de un error de npm. */
const firstLine = (s: string) =>
  s.split('\n').map((l) => l.replace(/^npm (error|warn) /, '').trim()).find((l) => l.length > 0) ?? ''

/** `ax-deploy publish`. Devuelve el informe; no lanza por comprobaciones fallidas (salen en `steps`). */
export async function publish(opts: PublishOptions): Promise<PublishReport> {
  const cwd = resolve(opts.cwd)
  const run = opts.runner ?? defaultRunner
  const runTest = opts.test ?? testServer
  const tokenFile = opts.publisherTokenFile ?? PUBLISHER_TOKEN_FILE
  const config = await loadConfig(cwd)
  const steps: PublishStep[] = []
  const add = (name: string, status: StepStatus, detail: string) => steps.push({ name, status, detail })

  // 1. build + test: lo que se publica es exactamente lo que se acaba de probar.
  const report: TestReport = await runTest({ cwd, ...(opts.outDir ? { outDir: opts.outDir } : {}) })
  const outDir = resolve(report.serverFile, '..')
  const failed = [...report.checks, ...report.tools].filter((c) => c.status === 'fail').length
  add('build y test', report.ok ? 'ok' : 'fail', report.ok ? 'servidor probado' : `${failed} comprobación(es) fallida(s): ejecuta "ax-deploy test"`)

  // 2. npm: sesión iniciada, versión libre y contenido del paquete (ensayo de npm, no publica nada).
  const who = await run('npm', ['whoami'], { cwd: outDir })
  if (who.code === 0) add('sesión de npm', 'ok', `como ${who.stdout.trim()}`)
  else add('sesión de npm', 'fail', 'no has iniciado sesión: ejecuta "npm login"')

  const spec = `${config.name}@${config.version}`
  const view = await run('npm', ['view', spec, 'version', '--json'], { cwd: outDir })
  if (view.code === 0 && view.stdout.trim()) {
    add('versión en npm', 'fail', `${spec} ya existe en npm: sube "version" en ax.config.json`)
  } else if (/E404/.test(view.stdout + view.stderr)) {
    add('versión en npm', 'ok', `${spec} está libre`)
  } else {
    add('versión en npm', 'fail', `no se pudo consultar npm: ${firstLine(view.stderr) || 'sin respuesta'}`)
  }

  const pack = await run('npm', ['publish', '--dry-run', '--json', '--access', 'public'], { cwd: outDir })
  const packed = pack.code === 0 ? parsePackJson(pack.stdout) : undefined
  if (packed?.files) {
    const kb = packed.size ? ` · ${Math.round(packed.size / 1024)} kB comprimido` : ''
    add('paquete npm (ensayo)', 'ok', `${packed.files.length} archivos: ${packed.files.map((f) => f.path).join(', ')}${kb}`)
  } else {
    add('paquete npm (ensayo)', 'fail', `npm publish --dry-run falló: ${firstLine(pack.stderr) || 'salida no reconocida'}`)
  }

  // 3. Official MCP Registry: mcp-publisher instalado, server.json válido y sesión iniciada.
  const help = await run(MCP_PUBLISHER, ['--help'], { cwd: outDir })
  if (help.code === 127) {
    add('mcp-publisher', 'fail', 'no está instalado: brew install mcp-publisher (ver docs del registro)')
  } else {
    const val = await run(MCP_PUBLISHER, ['validate', 'server.json'], { cwd: outDir })
    if (val.code === 0) add('server.json (mcp-publisher validate)', 'ok', 'válido')
    else add('server.json (mcp-publisher validate)', 'fail', firstLine(val.stdout + '\n' + val.stderr) || 'no válido')
    if (existsSync(tokenFile)) add('sesión del registro MCP', 'ok', 'mcp-publisher tiene sesión iniciada')
    else add('sesión del registro MCP', 'fail', 'no has iniciado sesión: ejecuta "mcp-publisher login github"')
  }

  const commands = [`(en ${outDir}) npm publish --access public`, `(en ${outDir}) ${MCP_PUBLISHER} publish server.json`]
  const ready = steps.every((s) => s.status !== 'fail')
  const mark = { ok: '✔', warn: '⚠', fail: '✖' } as const
  const summary = [
    `Paquete: ${spec} · registro MCP: ${config.mcpName}`,
    `Herramientas: ${report.tools.map((t) => `${t.tool} (${t.tier})`).join(', ')}`,
    ...steps.map((s) => `${mark[s.status]} ${s.name}: ${s.detail}`),
    ready ? 'Para publicar se ejecutaría, en este orden:' : 'No se puede publicar todavía. Se ejecutaría, en este orden:',
    ...commands.map((c) => `  ${c}`),
  ].join('\n')

  const result: PublishReport = { published: false, ready, steps, summary, commands, outDir }
  if (opts.dryRun || !ready) return result

  let go = Boolean(opts.confirm)
  if (!go && opts.ask) go = await opts.ask(summary)
  if (!go) return result

  // Publicación real: primero npm (el registro solo guarda metadatos y comprueba que el paquete exista).
  const npmPub = await run('npm', ['publish', '--access', 'public'], { cwd: outDir, interactive: true })
  if (npmPub.code !== 0) {
    add('npm publish', 'fail', 'npm publish falló (revisa el mensaje de npm arriba). No se ha tocado el registro MCP.')
    return { ...result, ready: false, steps }
  }
  add('npm publish', 'ok', `${spec} publicado en npm`)
  const mcpPub = await run(MCP_PUBLISHER, ['publish', 'server.json'], { cwd: outDir, interactive: true })
  if (mcpPub.code !== 0) {
    add('mcp-publisher publish', 'fail', 'falló; el paquete ya está en npm. Corrige y ejecuta "mcp-publisher publish" en la carpeta de salida.')
    return { ...result, steps }
  }
  add('mcp-publisher publish', 'ok', `${config.mcpName} publicado en el Official MCP Registry`)
  return { ...result, published: true, steps }
}
