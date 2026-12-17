import * as z from 'zod'
import type { CustomBilling } from '../billing/custom.js'
import { polarOffer, type PolarBilling } from '../billing/polar.js'
import { formatPrice, paidToolNotice, priceSentence } from '../billing/price.js'
import { assertToolList } from '../core/define-tool.js'
import type { Tier, ToolAnnotations, ToolDefinition } from '../core/types.js'

/** JSON Schema (subconjunto que usamos para documentar). */
export interface JsonSchema {
  type?: string | string[]
  format?: string
  description?: string
  enum?: unknown[]
  const?: unknown
  default?: unknown
  examples?: unknown[]
  items?: JsonSchema
  properties?: Record<string, JsonSchema>
  required?: string[]
  anyOf?: JsonSchema[]
  [k: string]: unknown
}

/** Lo que la documentación necesita saber de cada herramienta (sin el handler). */
export interface ToolInfo {
  name: string
  tier: Tier
  description: string
  /** Esquema JSON de la entrada, tal como la envía el agente. */
  inputSchema: JsonSchema
  /** Ejemplo de entrada válido, deducido del esquema. */
  example: Record<string, unknown>
  /** Problemas que resuelve, en palabras de quien la busca (vacío si el constructor no los declaró). */
  problems: string[]
  /** Anotaciones MCP declaradas por el constructor, si las hay. */
  annotations?: ToolAnnotations
}

/** Describe las herramientas para generar la documentación. Determinista: mismo input → mismo resultado. */
export function describeTools(tools: readonly ToolDefinition[]): ToolInfo[] {
  assertToolList(tools)
  return tools.map((t) => {
    const inputSchema = z.toJSONSchema(t.input, { io: 'input' }) as JsonSchema
    const example = exampleFor(inputSchema)
    return {
      name: t.name,
      tier: t.tier,
      description: t.description,
      inputSchema,
      example: isRecord(example) ? example : {},
      problems: [...(t.problems ?? [])],
      ...(t.annotations ? { annotations: { ...t.annotations } } : {}),
    }
  })
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/**
 * Valor de ejemplo para un esquema. Usa, por orden: `examples` (en Zod, `.meta({ examples: [...] })`),
 * `default`, `const`, el primer `enum` y, si no hay nada, un valor genérico según tipo y formato.
 */
export function exampleFor(s: JsonSchema): unknown {
  if (Array.isArray(s.examples) && s.examples.length > 0) return s.examples[0]
  if (s.default !== undefined) return s.default
  if (s.const !== undefined) return s.const
  if (Array.isArray(s.enum) && s.enum.length > 0) return s.enum[0]
  if (Array.isArray(s.anyOf) && s.anyOf[0]) return exampleFor(s.anyOf[0])
  const type = Array.isArray(s.type) ? s.type[0] : s.type
  switch (type) {
    case 'string':
      return stringExample(s.format)
    case 'integer':
    case 'number':
      return typeof s.minimum === 'number' ? s.minimum : 1
    case 'boolean':
      return true
    case 'null':
      return null
    case 'array':
      return s.items ? [exampleFor(s.items)] : []
    case 'object': {
      const out: Record<string, unknown> = {}
      const required = new Set(s.required ?? [])
      for (const [k, v] of Object.entries(s.properties ?? {})) {
        const hasHint = Array.isArray(v.examples) && v.examples.length > 0
        if (required.has(k) || hasHint) out[k] = exampleFor(v)
      }
      return out
    }
    default:
      return null
  }
}

function stringExample(format: string | undefined): string {
  switch (format) {
    case 'uri':
    case 'url':
      return 'https://example.com'
    case 'email':
      return 'user@example.com'
    case 'date-time':
      return '2026-01-01T00:00:00Z'
    case 'date':
      return '2026-01-01'
    case 'uuid':
      return '00000000-0000-4000-8000-000000000000'
    default:
      return 'text'
  }
}

/** Una línea por parámetro: `- url (string, uri, required): descripción`. */
export function describeParams(schema: JsonSchema): string[] {
  const required = new Set(schema.required ?? [])
  return Object.entries(schema.properties ?? {}).map(([name, p]) => {
    const type = Array.isArray(p.type) ? p.type.join(' | ') : (p.type ?? (p.enum ? 'enum' : 'any'))
    const bits = [type, p.format, required.has(name) ? 'required' : 'optional'].filter(Boolean).join(', ')
    const enumNote = Array.isArray(p.enum) ? ` One of: ${p.enum.map((v) => JSON.stringify(v)).join(', ')}.` : ''
    const desc = p.description ? `: ${p.description}` : ''
    return `- \`${name}\` (${bits})${desc}${enumNote}`
  })
}

/** Nombre del ejecutable: la parte sin ámbito del nombre npm (`@a/b` → `b`). */
export function binName(packageName: string): string {
  return packageName.split('/').pop() ?? packageName
}

/**
 * Freno provisional (se quita en el paso 4.2b): README, SKILL.md, llms.txt, llms-full.txt y las descripciones todavía
 * dan por hecho que se cobra con Polar. Con el cobro propio es mejor parar que generar textos falsos.
 */
export function polarOnly(billing: PolarBilling | CustomBilling | undefined): PolarBilling | undefined {
  if (billing?.provider === 'custom') {
    throw new Error(
      'ax.config.json es válido, pero esta versión todavía no sabe generar el paquete con tu propio cobro ' +
        '(provider "custom"): falta adaptar los textos, que hoy solo hablan de Polar.',
    )
  }
  return billing
}

/**
 * Aviso para la documentación generada cuando las herramientas de pago cobran en el sandbox de Polar (entorno de
 * pruebas): así nadie confunde una demo con un producto que cobra de verdad. `undefined` si no aplica.
 */
export function testPaymentsNotice(
  billing: { sandbox?: boolean } | undefined,
  tools: readonly Pick<ToolInfo, 'tier'>[],
): string | undefined {
  if (!billing?.sandbox || !tools.some((t) => t.tier === 'paid')) return undefined
  return (
    'DEMO WITH TEST PAYMENTS: paid tools use the Polar sandbox (test mode). No real money is charged and only ' +
    'sandbox test license keys unlock them.'
  )
}

/**
 * Texto de cobro para la documentación de una herramienta de pago: el mismo que AX-Deploy añade a su descripción en
 * el servidor MCP (precio, Polar y que llamarla sin licencia es gratis y seguro). `undefined` si no aplica.
 */
export function paidNoticeFor(anyBilling: PolarBilling | CustomBilling | undefined, tier: Tier): string | undefined {
  const billing = polarOnly(anyBilling)
  return billing && tier === 'paid' ? paidToolNotice(polarOffer(billing)) : undefined
}

/** `9 USD, one-time payment, through Polar.` (+ modo de pruebas) según la configuración, o `undefined` sin cobro. */
export function priceSentenceFor(anyBilling: PolarBilling | CustomBilling | undefined): string | undefined {
  const billing = polarOnly(anyBilling)
  return billing ? priceSentence(polarOffer(billing)) : undefined
}

/** Versión corta para tablas y resúmenes: `9 USD, one-time, via Polar` (+ `, test mode`). */
export function shortPriceFor(anyBilling: PolarBilling | CustomBilling | undefined): string | undefined {
  const billing = polarOnly(anyBilling)
  if (!billing) return undefined
  const o = polarOffer(billing)
  return `${formatPrice(o.price)}, one-time, via ${o.providerName}${o.testMode ? ', test mode' : ''}`
}

/** Aviso para Claude Code: las herramientas de un servidor recién añadido solo aparecen en una sesión nueva. */
export const NEW_SESSION_NOTE =
  'After `claude mcp add`, start a new Claude Code session: the tools of a newly added MCP server are not loaded ' +
  'into a session that was already open.'
