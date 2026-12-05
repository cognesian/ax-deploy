import { createHash } from 'node:crypto'
import type { AuditReceipt } from './types.js'

/**
 * Serializa un valor JSON de forma canónica (RFC 8785, JCS): claves ordenadas por unidades UTF-16, sin espacios,
 * cadenas y números como JSON.stringify. Mismo input lógico → mismos bytes → mismo hash, en cualquier máquina.
 * Rechaza lo que no es JSON (undefined suelto, NaN/Infinity, bigint, funciones, ciclos, cadenas con surrogates sueltos).
 * Las propiedades con valor undefined se omiten, como hace JSON.stringify.
 */
export function canonicalJson(value: unknown): string {
  return serialize(value, new Set())
}

function serialize(value: unknown, stack: Set<object>): string {
  if (value === null) return 'null'
  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false'
    case 'number':
      if (!Number.isFinite(value)) throw new TypeError(`Número no representable en JSON: ${value}`)
      return JSON.stringify(value)
    case 'string':
      if (!value.isWellFormed()) throw new TypeError('Cadena con surrogate UTF-16 suelto.')
      return JSON.stringify(value)
    case 'object':
      break
    default:
      throw new TypeError(`Tipo no representable en JSON: ${typeof value}`)
  }

  const obj = value as object
  if (stack.has(obj)) throw new TypeError('Estructura circular.')
  stack.add(obj)
  try {
    if (Array.isArray(obj)) {
      return `[${obj.map((v) => serialize(v, stack)).join(',')}]`
    }
    const proto = Object.getPrototypeOf(obj)
    if (proto !== Object.prototype && proto !== null) {
      throw new TypeError(`Objeto no plano: ${proto?.constructor?.name ?? 'desconocido'}`)
    }
    const record = obj as Record<string, unknown>
    // Orden por unidades UTF-16: es el orden por defecto de Array.prototype.sort con cadenas.
    const keys = Object.keys(record).filter((k) => record[k] !== undefined).sort()
    return `{${keys.map((k) => `${JSON.stringify(k)}:${serialize(record[k], stack)}`).join(',')}}`
  } finally {
    stack.delete(obj)
  }
}

/** SHA-256 en hexadecimal del JSON canónico del valor. */
export function hashInput(input: unknown): string {
  return createHash('sha256').update(canonicalJson(input), 'utf8').digest('hex')
}

export interface ReceiptParams {
  tool: string
  input: unknown
  rulesetVersion: string
  packageVersion: string
  /** Inyectable para tests reproducibles. Por defecto, ahora. */
  now?: Date
}

/** Crea el `audit_receipt` de una respuesta. */
export function createReceipt(p: ReceiptParams): AuditReceipt {
  return {
    tool: p.tool,
    input_hash: hashInput(p.input),
    ruleset_version: p.rulesetVersion,
    timestamp_utc: (p.now ?? new Date()).toISOString(),
    package_version: p.packageVersion,
  }
}
