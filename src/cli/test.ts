// `ax-deploy test`: arranca el server.js generado como lo haría un agente (proceso hijo por stdio), lista las
// herramientas y llama a cada una con su ejemplo: las gratis deben responder con resultado y recibo; las de pago,
// sin licencia, con PAYMENT_REQUIRED y el enlace de compra. Avisa si una respuesta es demasiado larga.
import { join, resolve } from 'node:path'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { loadConfig } from '../core/config.js'
import { AuditReceiptSchema, LICENSE_ENV_VAR, readLicenseKey } from '../core/types.js'
import type { ToolInfo } from '../generate/describe.js'
import { SERVER_FILE } from '../generate/package-json.js'
import { build } from './build.js'

/** Aviso del §6: respuestas compactas. */
export const MAX_RESPONSE_TOKENS = 1500

/** Estimación de tokens: ~4 caracteres por token (aproximación habitual; no llamamos a ningún tokenizador). */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4)

export type CheckStatus = 'ok' | 'warn' | 'fail'

export interface ToolCheck {
  tool: string
  tier: 'free' | 'paid'
  status: CheckStatus
  /** Qué se comprobó o qué falló, en una línea. */
  detail: string
  /** Tokens estimados de la respuesta. */
  tokens?: number
}

export interface TestReport {
  ok: boolean
  serverFile: string
  /** Comprobaciones generales (arranque, lista de herramientas). */
  checks: { name: string; status: CheckStatus; detail: string }[]
  tools: ToolCheck[]
}

export interface TestOptions {
  cwd: string
  /** Sustituye a `outDir` de la configuración. */
  outDir?: string
  /**
   * true: pasa al servidor la licencia de AX_LICENSE_KEY y espera que las herramientas de pago funcionen (consulta
   * a Polar). Por defecto el servidor arranca sin licencia y no se usa la red para el cobro.
   */
  withLicense?: boolean
  /** Tiempo máximo por llamada (ms). */
  timeoutMs?: number
}

type CallResult = { isError?: boolean; content?: unknown; structuredContent?: unknown }

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Entorno del servidor: el del constructor, sin la licencia salvo que se pida probarla. */
function serverEnv(withLicense: boolean): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && k !== LICENSE_ENV_VAR) env[k] = v
  const key = readLicenseKey()
  if (withLicense && key) env[LICENSE_ENV_VAR] = key
  return env
}

/**
 * Comprueba el `audit_receipt` de una respuesta. Devuelve un problema o `undefined`. El `input_hash` solo se
 * comprueba en formato: se calcula sobre el input ya validado por Zod, que puede añadir valores por defecto.
 */
function receiptProblem(sc: Record<string, unknown>, tool: string, version: string): string | undefined {
  const r = AuditReceiptSchema.safeParse(sc.audit_receipt)
  if (!r.success) return 'falta audit_receipt o no es válido'
  if (r.data.tool !== tool) return `audit_receipt.tool es "${r.data.tool}"`
  if (r.data.package_version !== version) return `audit_receipt.package_version es "${r.data.package_version}"`
  return undefined
}

function checkFree(t: ToolInfo, res: CallResult, version: string): ToolCheck {
  const base = { tool: t.name, tier: t.tier } as const
  const sc = res.structuredContent
  if (!isObj(sc)) return { ...base, status: 'fail', detail: 'la respuesta no trae structuredContent' }
  if (res.isError) {
    const msg = typeof sc.message === 'string' ? sc.message : JSON.stringify(sc)
    return { ...base, status: 'fail', detail: `error con el input de ejemplo: ${msg}` }
  }
  if (!('result' in sc)) return { ...base, status: 'fail', detail: 'la respuesta no trae "result"' }
  const problem = receiptProblem(sc, t.name, version)
  if (problem) return { ...base, status: 'fail', detail: problem }
  return { ...base, status: 'ok', detail: 'responde con resultado y audit_receipt' }
}

function checkPaidLocked(t: ToolInfo, res: CallResult, version: string): ToolCheck {
  const base = { tool: t.name, tier: t.tier } as const
  const sc = res.structuredContent
  if (!isObj(sc)) return { ...base, status: 'fail', detail: 'la respuesta no trae structuredContent' }
  if (res.isError) {
    return { ...base, status: 'fail', detail: 'PAYMENT_REQUIRED no debe ir marcado como isError (es un resultado normal)' }
  }
  if (sc.status !== 'PAYMENT_REQUIRED') {
    return { ...base, status: 'fail', detail: `sin licencia debía dar PAYMENT_REQUIRED y dio ${String(sc.status ?? 'un resultado')}` }
  }
  const unlock = isObj(sc.unlock) ? sc.unlock : {}
  if (typeof unlock.checkout_url !== 'string' || !unlock.checkout_url.startsWith('https://')) {
    return { ...base, status: 'fail', detail: 'PAYMENT_REQUIRED sin checkout_url https' }
  }
  if (typeof unlock.instructions_for_agent !== 'string' || typeof sc.preview !== 'string') {
    return { ...base, status: 'fail', detail: 'PAYMENT_REQUIRED sin preview o sin instrucciones' }
  }
  const price = isObj(unlock.price) ? unlock.price : undefined
  if (!price || typeof price.amount !== 'number' || typeof price.currency !== 'string') {
    return { ...base, status: 'fail', detail: 'PAYMENT_REQUIRED sin precio (unlock.price)' }
  }
  const problem = receiptProblem(sc, t.name, version)
  if (problem) return { ...base, status: 'fail', detail: problem }
  return {
    ...base,
    status: 'ok',
    detail: `PAYMENT_REQUIRED con precio ${String(price.amount)} ${price.currency} y enlace ${unlock.checkout_url}`,
  }
}

/**
 * Ejecuta la prueba. No lanza por fallos de las herramientas (los devuelve en el informe); sí lanza si no hay
 * configuración o no se puede construir.
 */
export async function testServer(opts: TestOptions): Promise<TestReport> {
  const cwd = resolve(opts.cwd)
  const config = await loadConfig(cwd)
  const timeout = opts.timeoutMs ?? 30_000
  const withLicense = Boolean(opts.withLicense)
  if (withLicense && !readLicenseKey()) {
    throw new Error(`--with-license necesita una licencia de prueba en la variable de entorno ${LICENSE_ENV_VAR}.`)
  }

  // Siempre se construye antes: así se prueba exactamente lo que se publicaría.
  const { outDir, tools } = await build({ cwd, ...(opts.outDir ? { outDir: opts.outDir } : {}) })
  const serverFile = join(outDir, SERVER_FILE)

  const report: TestReport = { ok: false, serverFile, checks: [], tools: [] }
  const client = new Client({ name: 'ax-deploy-test', version: '1.0.0' })
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [serverFile],
    cwd: outDir,
    env: serverEnv(withLicense),
    stderr: 'pipe',
  })
  try {
    try {
      await client.connect(transport)
      report.checks.push({ name: 'arranque', status: 'ok', detail: 'el servidor arranca y responde por stdio' })
    } catch (e) {
      report.checks.push({ name: 'arranque', status: 'fail', detail: `no arranca: ${(e as Error).message}` })
      return report
    }

    const listed = (await client.listTools(undefined, { timeout })).tools
    const names = listed.map((t) => t.name)
    const expected = tools.map((t) => t.name)
    const same = expected.length === names.length && expected.every((n, i) => n === names[i])
    report.checks.push({
      name: 'herramientas',
      status: same ? 'ok' : 'fail',
      detail: same ? names.join(', ') : `el servidor lista [${names.join(', ')}] y se esperaba [${expected.join(', ')}]`,
    })

    for (const t of tools) {
      let res: CallResult
      try {
        res = (await client.callTool({ name: t.name, arguments: t.example }, { timeout })) as CallResult
      } catch (e) {
        report.tools.push({ tool: t.name, tier: t.tier, status: 'fail', detail: `la llamada falló: ${(e as Error).message}` })
        continue
      }
      const check =
        t.tier === 'paid' && !withLicense ? checkPaidLocked(t, res, config.version) : checkFree(t, res, config.version)
      const text = JSON.stringify(res.content ?? res.structuredContent ?? '')
      check.tokens = estimateTokens(text)
      if (check.status === 'ok' && check.tokens > MAX_RESPONSE_TOKENS) {
        check.status = 'warn'
        check.detail += ` · respuesta larga: ~${check.tokens} tokens (recomendado ≤ ${MAX_RESPONSE_TOKENS})`
      }
      report.tools.push(check)
    }
  } finally {
    await client.close().catch(() => {})
  }
  report.ok = [...report.checks, ...report.tools].every((c) => c.status !== 'fail')
  return report
}

/** Informe en texto para la terminal. */
export function formatTestReport(r: TestReport): string {
  const mark = { ok: '✔', warn: '⚠', fail: '✖' } as const
  const lines = [`Probando ${r.serverFile}`]
  for (const c of r.checks) lines.push(`${mark[c.status]} ${c.name}: ${c.detail}`)
  for (const t of r.tools) {
    const tokens = t.tokens !== undefined ? ` (~${t.tokens} tokens)` : ''
    lines.push(`${mark[t.status]} ${t.tool} [${t.tier}]: ${t.detail}${tokens}`)
  }
  lines.push(r.ok ? 'Resultado: todo en verde.' : 'Resultado: hay fallos.')
  return lines.join('\n')
}
