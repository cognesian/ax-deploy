// Servidor MCP que lleva dentro el paquete generado. `build` lo empaqueta junto con las herramientas del
// constructor en un único `server.js`; este archivo no importa nada de construcción (ni esbuild ni el disco).
import { McpServer } from '@modelcontextprotocol/server'
import { serveStdio, type StdioServerHandle } from '@modelcontextprotocol/server/stdio'
import { assertToolList } from '../core/define-tool.js'
import { createReceipt } from '../core/receipt.js'
import type { AuditReceipt, ToolDefinition } from '../core/types.js'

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
  status: 'ERROR' | 'UNAVAILABLE'
  message: string
  audit_receipt: AuditReceipt
}

type CallResult = {
  content: { type: 'text'; text: string }[]
  structuredContent: Record<string, unknown>
  isError?: boolean
}

function asResult(payload: ToolSuccess | ToolFailure, isError: boolean): CallResult {
  const structuredContent = { ...payload } as Record<string, unknown>
  // Texto JSON compacto además del contenido estructurado, para clientes que solo leen texto.
  const r: CallResult = { content: [{ type: 'text', text: JSON.stringify(payload) }], structuredContent }
  if (isError) r.isError = true
  return r
}

/**
 * Crea un servidor MCP con las herramientas declaradas. Valida los argumentos con el esquema Zod de cada una
 * (lo hace el SDK antes de llamar al handler) y añade `audit_receipt` a toda respuesta.
 */
export function createMcpServer(
  tools: readonly ToolDefinition[],
  meta: ServerMeta,
  opts: { now?: () => Date } = {},
): McpServer {
  assertToolList(tools)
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

    server.registerTool(
      tool.name,
      { description: tool.description, inputSchema: tool.input },
      async (input: unknown): Promise<CallResult> => {
        if (tool.tier === 'paid') {
          // El cobro (Polar) llega en el paso 0.4. Hasta entonces, una herramienta de pago nunca se ejecuta gratis.
          return asResult(
            {
              status: 'UNAVAILABLE',
              message: 'Herramienta de pago: el cobro todavía no está configurado en este servidor.',
              audit_receipt: receipt(input),
            },
            true,
          )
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

/**
 * Arranca el servidor por stdio. Atiende tanto a clientes con el protocolo MCP 2026-07-28 como a los de
 * revisiones 2025 (`legacy: 'serve'`, el valor por defecto del SDK, aquí explícito).
 */
export function serve(tools: readonly ToolDefinition[], meta: ServerMeta): StdioServerHandle {
  return serveStdio(() => createMcpServer(tools, meta), { legacy: 'serve' })
}
