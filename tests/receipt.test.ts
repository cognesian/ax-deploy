import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { canonicalJson, createReceipt, hashInput } from '../src/core/receipt.js'
import { AuditReceiptSchema } from '../src/core/types.js'

describe('canonicalJson (RFC 8785)', () => {
  it('ordena claves recursivamente y no deja espacios', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: null } })).toBe(
      '{"a":{"c":null,"d":[3,{"y":2,"z":1}]},"b":1}',
    )
  })

  it('ordena por unidades UTF-16, no por idioma', () => {
    // "€" (U+20AC) va antes que "😀" (U+D83D…) y tras las mayúsculas/minúsculas ASCII.
    expect(canonicalJson({ '😀': 1, '€': 2, a: 3, B: 4 })).toBe('{"B":4,"a":3,"€":2,"😀":1}')
  })

  it('serializa números como ECMAScript', () => {
    expect(canonicalJson([1e21, 0.1, -0, 1.0, 1e-7])).toBe('[1e+21,0.1,0,1,1e-7]')
  })

  it('omite propiedades undefined y rechaza lo que no es JSON', () => {
    expect(canonicalJson({ a: undefined, b: 1 })).toBe('{"b":1}')
    expect(() => canonicalJson(NaN)).toThrow()
    expect(() => canonicalJson(Infinity)).toThrow()
    expect(() => canonicalJson(1n)).toThrow()
    expect(() => canonicalJson(undefined)).toThrow()
    expect(() => canonicalJson(new Date())).toThrow(/no plano/)
    expect(() => canonicalJson('\uD800')).toThrow(/surrogate/)
    const loop: Record<string, unknown> = {}
    loop.self = loop
    expect(() => canonicalJson(loop)).toThrow(/circular/)
  })

  it('permite el mismo objeto repetido sin ser ciclo', () => {
    const shared = { x: 1 }
    expect(canonicalJson({ a: shared, b: shared })).toBe('{"a":{"x":1},"b":{"x":1}}')
  })
})

describe('hashInput', () => {
  it('es independiente del orden de las claves', () => {
    expect(hashInput({ url: 'https://a.eu', deep: true })).toBe(hashInput({ deep: true, url: 'https://a.eu' }))
  })

  it('coincide con un SHA-256 calculado a mano sobre el JSON canónico', () => {
    const expected = createHash('sha256').update('{"url":"https://a.eu"}').digest('hex')
    expect(hashInput({ url: 'https://a.eu' })).toBe(expected)
  })

  it('valor fijo reproducible (si cambia, rompe recibos ya emitidos)', () => {
    expect(hashInput({})).toBe('44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a')
  })
})

describe('createReceipt', () => {
  it('produce un recibo válido y reproducible', () => {
    const now = new Date('2026-12-05T10:00:00Z')
    const p = { tool: 'quick_scan', input: { url: 'https://a.eu' }, rulesetVersion: '1', packageVersion: '0.1.0', now }
    const r = createReceipt(p)
    expect(AuditReceiptSchema.parse(r)).toEqual(r)
    expect(r).toEqual(createReceipt(p))
    expect(r.timestamp_utc).toBe('2026-12-05T10:00:00.000Z')
  })
})
