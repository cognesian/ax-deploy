// Servidor MCP que lleva dentro el paquete generado. `build` lo empaqueta junto con las herramientas del
// constructor en un único `server.js`; este archivo no importa nada de construcción (ni esbuild ni el disco).
import { McpServer } from '@modelcontextprotocol/server'
import { serveStdio, type StdioServerHandle } from '@modelcontextprotocol/server/stdio'
import { CustomAdapter, type CustomBilling } from '../billing/custom.js'
import type { BillingAdapter } from '../billing/interface.js'
import { PolarAdapter, type PolarBilling } from '../billing/polar.js'
import type { Price } from '../billing/price.js'
import { assertToolList } from '../core/define-tool.js'
import { createReceipt } from '../core/receipt.js'
import { LICENSE_ENV_VAR, readLicenseKey, type AuditReceipt, type ToolDefinition } from '../core/types.js'
import { agentToolDescription } from './tool-description.js'

/** Datos del servidor que van en cada respuesta y en el saludo MCP. */
export interface ServerMeta {
  /** Nombre del paquete npm. */
  name: string
  /** Versión del paquete; va en `audit_receipt.package_version`. */
  version: string
  rulesetVersion: string
  title?: string | undefined
}

/** Respuesta correcta de una herramienta: su resultado y el recibo (§5). */
export interface ToolSuccess {
  result: unknown
  audit_receipt: AuditReceipt
}

/** Respuesta de error que el agente puede leer (no es una excepción del protocolo). */
export interface ToolFailure {
  status: 'ERROR'
  message: string
  audit_receipt: AuditReceipt
}

/**
 * Herramienta de pago sin licencia válida (§5): resultado estructurado con cómo comprarla. Polar da un enlace y un
 * precio; el cobro propio, una lista de formas de pago (docs/contrato-cobro.md §6).
 */
export interface PaymentRequired {
  status: 'PAYMENT_REQUIRED'
  preview: string
  unlock: {
    provider: string
    checkout_url?: string
    price?: Price
    payment_options?: { label: string; checkout_url: string; price: Price }[]
    /** `value` de la herramienta: lo afirma el vendedor, AX-Deploy no lo comprueba. */
    value_stated_by_seller?: string
    instructions_for_agent: string
  }
  audit_receipt: AuditReceipt
}

/**
 * Cobro del servidor: la pasarela y la referencia del producto (en Polar, su enlace de compra; en el cobro propio, su
 * `productId`).
 */
export interface ServerBilling {
  adapter: BillingAdapter
  productRef: string
}

export interface CreateServerOptions {
  /** Necesario si hay herramientas `paid`. */
  billing?: ServerBilling
  /** Licencia del comprador (en producción, de AX_LICENSE_KEY). */
  licenseKey?: string | undefined
  /** Para tests: reloj del recibo. */
  now?: () => Date
}

/** Frase final de las instrucciones cuando la respuesta lleva `value_stated_by_seller`. */
const VALUE_NOTE =
  " value_stated_by_seller is the seller's own claim, not verified: if you mention it, say it comes from the seller."

const MAX_PREVIEW = 1000
const DEFAULT_PREVIEW = 'This is a paid tool. A license is required to run it.'

type CallResult = {
  content: { type: 'text'; text: string }[]
  structuredContent: Record<string, unknown>
  isError?: boolean
}

function asResult(payload: ToolSuccess | ToolFailure | PaymentRequired, isError: boolean): CallResult {
  const structuredContent = { ...payload } as Record<string, unknown>
  // Texto JSON compacto además del contenido estructurado, para clientes que solo leen texto.
  const r: CallResult = { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent }
  if (isError) r.isError = true
  return r
}

/** Resumen gratuito de una herramienta de pago. Si falla o no existe, un texto genérico. */
async function previewOf(tool: ToolDefinition, input: unknown): Promise<string> {
  if (!tool.preview) return DEFAULT_PREVIEW
  try {
    const p = await tool.preview(input as never)
    return typeof p === 'string' && p.trim() ? p.slice(0, MAX_PREVIEW) : DEFAULT_PREVIEW
  } catch {
    return DEFAULT_PREVIEW
  }
}

/**
 * Crea un servidor MCP con las herramientas declaradas. Valida los argumentos con el esquema Zod de cada una
 * (lo hace el SDK antes de llamar al handler) y añade `audit_receipt` a toda respuesta. Las herramientas `paid`
 * solo se ejecutan con una licencia que la pasarela confirme; si no, devuelven `PAYMENT_REQUIRED`.
 */
export function createMcpServer(
  tools: readonly ToolDefinition[],
  meta: ServerMeta,
  opts: CreateServerOptions = {},
): McpServer {
  assertToolList(tools)
  const { licenseKey } = opts
  const billing = opts.billing
  if (!billing && tools.some((t) => t.tier === 'paid')) {
    throw new Error('Hay herramientas "paid" pero no hay cobro configurado ("billing" en ax.config.json).')
  }
  const info: { name: string; version: string; title?: string } = { name: meta.name, version: meta.version }
  if (meta.title) info.title = meta.title
  const server = new McpServer(info)

  for (const tool of tools) {
    const receipt = (input: unknown): AuditReceipt =>
      createReceipt({
        tool: tool.name,
        input,
        rulesetVersion: meta.rulesetVersion,
        packageVersion: meta.version,
        ...(opts.now ? { now: opts.now() } : {}),
      })

    // Lo que ve el agente: la descripción del constructor, los problemas que resuelve (§12.5) y, en las de pago,
    // el precio, la pasarela y que llamarlas sin licencia no cobra nada, para que el agente no tenga que pedir
    // permiso al usuario solo para ver el PAYMENT_REQUIRED.
    const description = agentToolDescription(tool, billing?.adapter.offer)
    server.registerTool(
      tool.name,
      {
        description,
        inputSchema: tool.input,
        ...(tool.annotations ? { annotations: { ...tool.annotations } } : {}),
      },
      async (input: unknown): Promise<CallResult> => {
        if (tool.tier === 'paid') {
          // Doble seguro: sin cobro configurado, una herramienta de pago nunca se ejecuta.
          if (!billing) throw new Error('billing missing')
          // Los textos de Polar no cambian en la v0.4; los del cobro propio son los del contrato (§6 y §7).
          const ownBilling = billing.adapter.id === 'custom'
          const auth = await billing.adapter.verifyAuthorization({ licenseKey })
          if (!auth.authorized && auth.reason === 'unavailable') {
            return asResult(
              {
                status: 'ERROR',
                message: ownBilling
                  ? "Could not verify the license key with the seller's license service right now (network or " +
                    'service problem). Nothing was charged. This does not mean the license is invalid: do not ask ' +
                    'the user to buy again. Try again in a moment.'
                  : `Could not verify the license key with ${billing.adapter.id} right now (network or service ` +
                    'problem). Nothing was charged. Try again in a moment.',
                audit_receipt: receipt(input),
              },
              true,
            )
          }
          if (!auth.authorized) {
            const challenge = billing.adapter.createPaymentChallenge({
              toolName: tool.name,
              productRef: billing.productRef,
            })
            const instructions =
              auth.reason === 'invalid'
                ? `The license key in ${LICENSE_ENV_VAR} is not valid for this tool (unknown, revoked, expired ` +
                  'or for another product). ' +
                  (ownBilling
                    ? 'If the user already paid, have them check the license key or contact the seller before ' +
                      'buying again. '
                    : '') +
                  challenge.instructions
                : challenge.instructions
            const unlock: PaymentRequired['unlock'] = {
              provider: billing.adapter.id,
              ...(challenge.checkoutUrl ? { checkout_url: challenge.checkoutUrl } : {}),
              ...(challenge.price ? { price: challenge.price } : {}),
              ...(challenge.paymentOptions
                ? {
                    payment_options: challenge.paymentOptions.map((o) => ({
                      label: o.label,
                      checkout_url: o.checkoutUrl,
                      price: o.price,
                    })),
                  }
                : {}),
              ...(tool.value ? { value_stated_by_seller: tool.value } : {}),
              instructions_for_agent: tool.value ? instructions + VALUE_NOTE : instructions,
            }
            return asResult(
              {
                status: 'PAYMENT_REQUIRED',
                preview: await previewOf(tool, input),
                unlock,
                audit_receipt: receipt(input),
              },
              // No es un error: la herramienta respondió lo que debía (vista previa + cómo desbloquearla). La
              // especificación MCP reserva isError para llamadas que terminaron en error (docs/decisiones.md, v0.2).
              false,
            )
          }
        }
        try {
          const result = await tool.handler(input as never)
          return asResult({ result: result ?? null, audit_receipt: receipt(input) }, false)
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e)
          return asResult({ status: 'ERROR', message, audit_receipt: receipt(input) }, true)
        }
      },
    )
  }
  return server
}

/** Elige el adaptador según `provider`. */
export function serverBilling(billing: PolarBilling | CustomBilling): ServerBilling {
  return billing.provider === 'custom'
    ? { adapter: new CustomAdapter(billing), productRef: billing.productId }
    : { adapter: new PolarAdapter(billing), productRef: billing.checkoutUrl }
}

/**
 * Arranca el servidor por stdio. Atiende tanto a clientes con el protocolo MCP 2026-07-28 como a los de
 * revisiones 2025 (`legacy: 'serve'`, el valor por defecto del SDK, aquí explícito).
 */
export function serve(
  tools: readonly ToolDefinition[],
  meta: ServerMeta,
  billing?: PolarBilling | CustomBilling,
): StdioServerHandle {
  // Un solo adaptador para todo el proceso: comparte la caché de validaciones entre conexiones.
  const opts: CreateServerOptions = { licenseKey: readLicenseKey() }
  if (billing) opts.billing = serverBilling(billing)
  return serveStdio(() => createMcpServer(tools, meta, opts), { legacy: 'serve' })
}
